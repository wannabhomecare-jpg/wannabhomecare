/**
 * 오픈 전 점검. 하나라도 걸리면 목록을 출력하고 실패한다(종료 코드 1).
 * 실행: npm run check:launch  (.env.local 이 있으면 그 값을 읽는다. 배포 값으로 볼 때는 환경변수를 넘긴다)
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { DEFAULT_SERVICES } from "../src/lib/services";
import { DEFAULT_HERO_SLIDES } from "../src/lib/site-content";
import { normalizeKakao, normalizePhone } from "../src/lib/contact";
import { CATEGORIES, listDrafts } from "../src/content/categories";
import { normalizeBeforeAfter, publishedBeforeAfter } from "../src/lib/media-items";
import { imageMetaProblems, mp4Info } from "./lib/media-meta.mjs";
import { PRIVACY_OVERSEAS_DRAFT } from "../src/content/privacy";
import { isTestSender, readSyncConfig } from "../src/lib/sync/config";

const root = path.resolve(import.meta.dirname, "..");

/** stage: 단계 한 줄(오픈 때 npm run launch 가 바꿈) · sync: Phase 3 시트·메일·도메인 인증 · other: 그 밖의 모든 것 */
export type FailGroup = "stage" | "sync" | "other";
export type LaunchFail = { group: FailGroup; text: string };

/** 점검을 돌려 실패·알림 목록을 돌려준다(출력하지 않는다). env 로 배포 값을 흉내 낼 수 있다 */
export async function runLaunchChecks(
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ fails: LaunchFail[]; notes: string[] }> {
  const out: LaunchFail[] = [];
  const notes: string[] = [];
  let group: FailGroup = "other";
  const fails = {
    push: (text: string) => out.push({ group, text }),
    get length() {
      return out.length;
    },
  };

  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  }

  // 1) 단계
  group = "stage";
  if (env.NEXT_PUBLIC_SITE_STAGE !== "production") {
    fails.push(
      `단계가 production 이 아닙니다(지금: ${env.NEXT_PUBLIC_SITE_STAGE || "비어 있음 → preview"}).`,
    );
  }
  group = "other";
  // 2) 연락처
  if (!normalizePhone(env.NEXT_PUBLIC_PHONE))
    fails.push("전화번호(NEXT_PUBLIC_PHONE)가 비어 있거나 형식이 틀립니다.");
  if (!normalizeKakao(env.NEXT_PUBLIC_KAKAO_CHANNEL_URL))
    fails.push(
      "카카오 채널(NEXT_PUBLIC_KAKAO_CHANNEL_URL)이 비어 있거나 pf.kakao.com/_<ID> 형식이 아닙니다.",
    );
  // 3) 사진 준비 중 자리표시
  for (const s of DEFAULT_SERVICES)
    if (!s.image) fails.push(`서비스 카드 '${s.name}' 사진이 '사진 준비 중'입니다.`);
  DEFAULT_HERO_SLIDES.forEach((s, i) => {
    if (!s.image) fails.push(`첫 화면 ${i + 1}장(${s.title1}) 사진이 '사진 준비 중'입니다.`);
  });
  // 4) 푸터 AI 이미지 안내
  const footer = readFileSync(path.join(root, "src/components/landing/Footer.tsx"), "utf8");
  if (!footer.includes("일부 이미지는 AI로 제작한 연출 이미지입니다."))
    fails.push("푸터의 AI 이미지 안내 문구가 없습니다.");
  // 5) 쓰면 안 되는 문구(화면·검색 설명)
  const banned = [
    "추가금 0",
    "추가금 없",
    "추가 비용 0",
    "추가 비용 없",
    "금액 그대로",
    "금액이 달라지지",
    "견적 그대로",
    "방문 견적",
    "출장 견적",
  ];
  for (const f of [...walk(path.join(root, "src")), ...walk(path.join(root, "public"))]) {
    if (!/\.(tsx?|css|txt|json|svg|md)$/.test(f)) continue;
    const text = readFileSync(f, "utf8");
    for (const b of banned)
      if (text.includes(b)) fails.push(`쓰면 안 되는 문구 '${b}': ${path.relative(root, f)}`);
  }

  // 6) 카테고리 초안 — 카테고리·항목별로 센다
  const drafts = listDrafts();
  if (drafts.length) {
    const by = new Map<string, number>();
    for (const d of drafts) by.set(d.name, (by.get(d.name) ?? 0) + 1);
    fails.push(
      `카테고리 초안 ${drafts.length}건이 남아 있습니다(${[...by].map(([n, c]) => `${n} ${c}`).join(" · ")}).`,
    );
    for (const d of drafts) fails.push(`  초안: ${d.name} · ${d.item}`);
  }
  // 7) public/real/ 메타데이터 — 사진 exif·xmp, 영상 위치·날짜·기기 태그가 없어야 한다
  const realDir = path.join(root, "public/real");
  for (const f of walk(realDir)) {
    const rel = path.relative(root, f);
    if (/\.(webp|jpe?g|png)$/i.test(f)) {
      const p = await imageMetaProblems(f);
      if (p.length) fails.push(`메타데이터가 남은 사진: ${rel} (${p.join(", ")})`);
    } else if (/\.mp4$/i.test(f)) {
      const info = mp4Info(f);
      if (info.problems.length)
        fails.push(`메타데이터가 남은 영상: ${rel} (${info.problems.join(", ")})`);
    }
  }

  // 8) 시트·메일(Phase 3) — 값은 출력하지 않고 이름만
  group = "sync";
  {
    const sync = readSyncConfig({ ...env, SYNC_DISABLED: undefined });
    if (!sync.sheets)
      fails.push(`구글 시트 설정이 비어 있습니다(${sync.missing.sheets.join(", ")}).`);
    if (!sync.mail) fails.push(`알림 메일 설정이 비어 있습니다(${sync.missing.mail.join(", ")}).`);
    if (!env.NOTIFY_EMAILS?.trim()) fails.push("받는 주소(NOTIFY_EMAILS)가 비어 있습니다.");
    if (isTestSender(env.MAIL_FROM))
      fails.push("보내는 주소(MAIL_FROM)가 비어 있거나 시험용 주소(resend.dev)입니다.");
    const key = env.RESEND_ADMIN_API_KEY || env.RESEND_API_KEY;
    let verified = false;
    if (key) {
      try {
        const r = await fetch("https://api.resend.com/domains", {
          headers: { Authorization: `Bearer ${key}` },
        });
        const j = (await r.json()) as { data?: { name: string; status: string }[] };
        verified = !!j.data?.some(
          (d) => d.name === "wannabhomecare.com" && d.status === "verified",
        );
        if (!r.ok)
          notes.push(
            "Resend 도메인 목록을 읽지 못했습니다(보내기 전용 키는 목록을 볼 수 없습니다. RESEND_ADMIN_API_KEY 로 봅니다).",
          );
      } catch {
        notes.push("Resend 도메인 상태를 확인하지 못했습니다.");
      }
    }
    if (!verified)
      fails.push(
        "메일 도메인 wannabhomecare.com 이 Resend 에서 인증되지 않았습니다(가비아 DNS 입력 뒤 인증).",
      );
  }
  group = "other";
  // 9) 개인정보처리방침 초안
  if (PRIVACY_OVERSEAS_DRAFT)
    fails.push(
      "개인정보처리방침의 '처리를 맡기는 곳(Google · Resend)'과 '국외 이전' 절이 초안입니다(src/content/privacy.ts).",
    );

  // 알림(실패시키지 않는다)
  // 전·후 짝이 없는 카테고리
  try {
    const url = env.NEXT_PUBLIC_SUPABASE_URL;
    const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) {
      const r = await fetch(`${url}/rest/v1/site_content?select=value&key=eq.before_after`, {
        headers: { apikey: key },
      });
      const items = normalizeBeforeAfter((await r.json())[0]?.value ?? []);
      const empty = Object.values(CATEGORIES).filter(
        (c) => publishedBeforeAfter(items, c.slug).length === 0,
      );
      if (empty.length)
        notes.push(
          `공개된 전·후 사진이 없는 카테고리: ${empty.map((c) => c.name).join(" · ")} (오픈 단계에서 그 블록은 숨겨집니다)`,
        );
    }
  } catch {
    notes.push("전·후 사진 개수를 DB 에서 읽지 못했습니다.");
  }
  notes.push(
    "공개된 후기 캡처 수는 DB 에서 확인합니다. 0건이면 오픈 단계에서 후기 블록이 숨겨집니다.",
  );
  notes.push(
    "인스타그램 게시물 칸은 연결돼 있고 옮겨 둔 게시물이 3개 이상이면 그 게시물, 아니면 관리자에서 직접 올린 게시물이 3개 이상이면 그것을 보입니다(Phase 4g). 둘 다 아니면 구역 머리와 '인스타그램에서 최신 작업 보기' 한 칸만 보입니다(상태: 관리자 › 사이트 설정 › 인스타그램).",
  );
  notes.push("사람이 확인할 항목은 docs/launch-checklist.md 에 있습니다.");

  return { fails: out, notes };
}

/** 실패 목록 출력(값은 없음). 초안 줄처럼 들여 쓴 줄은 그대로 */
export function printLaunchChecks(r: { fails: LaunchFail[]; notes: string[] }) {
  console.log("## check:launch");
  for (const n of r.notes) console.log(`알림: ${n}`);
  if (r.fails.length) {
    console.log(`\n실패 ${r.fails.filter((f) => !f.text.startsWith("  ")).length}건`);
    for (const f of r.fails) console.log(`- ${f.text}`);
  } else console.log("\n통과");
}

// 직접 실행할 때만(npm run check:launch). launch.ts 가 가져다 쓸 때는 돌지 않는다
if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runLaunchChecks();
  printLaunchChecks(r);
  process.exit(r.fails.length ? 1 : 0);
}
