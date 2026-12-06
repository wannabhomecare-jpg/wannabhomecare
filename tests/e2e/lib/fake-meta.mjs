/**
 * 시험용 가짜 메타 서버(Phase 5) — 이 컴퓨터 안에서만 돈다. 진짜 메타 · 인스타그램에는 아무것도 보내지 않는다.
 *
 * 격리 서버는 INSTAGRAM_FAKE_META=http://127.0.0.1:<포트> 로 이 서버를 메타 대신 부른다(lib/instagram/config.ts).
 *  - GET /dialog/oauth                         로그인 화면 흉내: 바로 redirect_uri 로 돌려보낸다(code 또는 취소)
 *  - GET /graph/v27.0/oauth/access_token       코드 교환(한 번만 쓰는 code, client_secret · redirect_uri 확인)
 *  - GET /graph/v27.0/me/assigned_instagram_accounts  계정 확인
 *  - GET /graph/v27.0/<IG ID>/media            게시물 목록(만료 상황이면 190/463)
 *  - GET /graph/v27.0/debug_token              토큰 상태
 *  - GET /img/<ID>.jpg                         게시물 사진(코드로 만든 단색 그림)
 * 그 밖의 주소가 불리면 unexpected 에 남는다(코드가 부르는 메타 주소는 위 다섯 가지뿐이어야 한다).
 * 기록에는 경로와 인자 이름만 남긴다(값은 시험이 필요한 것만 따로 둔다).
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import sharp from "sharp";

export const FAKE_PORT = 3299;
export const VERSION = "v27.0";
export const OWNER = { id: "17841400000000001", username: "wannab.homecare" };
export const OTHER = { id: "17841400000000002", username: "someone.else" };
/** 예비 길(토큰 옮기기) 시험용 토큰 */
export const SEED_TOKEN = { owner: "seed-owner-0123456789abcdef", other: "seed-other-0123456789abcdef" };

/**
 * 이번 실행의 표시. 게시물 ID 에 넣어 실행마다 사진 주소가 달라지게 한다
 * (앞 실행이 같은 주소로 올린 사진이 저장소 CDN · 이미지 최적화 캐시에 남아 있어도 섞이지 않게).
 */
export const RUN = String(Date.now() % 1e6).padStart(6, "0");
/** n 번째 시험 게시물의 ID(숫자 15자리, 끝 7자리가 n) */
export const postId = (n) => `17${RUN}${String(n).padStart(7, "0")}`;

/** 게시물 하나. kind: IMAGE · VIDEO · CAROUSEL_ALBUM · NOURL(media_url 이 빠진 사진) */
export function post(base, n, kind = "IMAGE", hoursAgo = n) {
  const id = postId(n);
  const img = `${base}/img/${id}.jpg`;
  const m = {
    id,
    caption: n % 4 === 0 ? undefined : `시험 게시물 ${n} · 줄눈 시공 #워너비홈케어`,
    media_type: kind === "NOURL" ? "IMAGE" : kind,
    permalink: `https://www.instagram.com/p/E2E${n}/`,
    timestamp: new Date(Date.UTC(2026, 10, 30, 12) - hoursAgo * 3600_000).toISOString().replace(".000Z", "+0000"),
  };
  if (kind === "IMAGE" || kind === "CAROUSEL_ALBUM") m.media_url = img;
  if (kind === "VIDEO") {
    m.media_url = `${base}/video/${id}.mp4`;
    m.thumbnail_url = img;
  }
  return m;
}

/** 기본 목록 12개: 사진 · 영상 · 여러 장 섞음, 5번째(n=4)는 media_url 이 빠진 사진(건너뛰어야 한다) */
export function defaultPosts(base) {
  const kinds = ["IMAGE", "VIDEO", "IMAGE", "CAROUSEL_ALBUM", "NOURL", "IMAGE", "VIDEO", "IMAGE", "CAROUSEL_ALBUM", "IMAGE", "IMAGE", "IMAGE"];
  return kinds.map((k, i) => post(base, i, k, i + 1));
}

/** 시험 사진: 게시물마다 다른 색 바탕에 번호(캡처에서 칸이 구별되게). 고객 사진이 아니다 */
const PALETTE = ["#8a5a44", "#3f7d6e", "#6b5b95", "#c0843c", "#4f6d8f", "#9b4f63", "#5c7f3a", "#7a6a58", "#3d6f8f", "#8f5f8a", "#a0703c", "#4a7a74"];
function testImageSvg(id) {
  const n = Number(id.slice(-7));
  const bg = PALETTE[n % PALETTE.length];
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="${bg}"/>` +
      `<text x="540" y="760" font-family="DejaVu Sans, sans-serif" font-size="260" font-weight="700" fill="#ffffff" fill-opacity="0.85" text-anchor="middle">E2E ${n}</text></svg>`,
  );
}

export async function startFakeMeta({ port = FAKE_PORT, appId, appSecret } = {}) {
  const base = `http://127.0.0.1:${port}`;
  const st = {
    dialog: "ok", // ok | cancel
    account: "owner", // owner | other
    expired: false,
    posts: defaultPosts(base),
    calls: [],
    unexpected: [],
    dialogs: [], // 받은 로그인 화면 인자(시험이 비교)
    redirects: [], // 돌려보낸 주소(다시 쓰기 시험)
    exchanges: [], // 받은 코드 교환 인자 이름과 맞았는지
    codes: new Map(), // code → account
    tokens: new Map([
      [SEED_TOKEN.owner, "owner"],
      [SEED_TOKEN.other, "other"],
    ]),
  };
  const json = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const tokenError = { error: { message: "Error validating access token: Session has expired.", type: "OAuthException", code: 190, error_subcode: 463 } };

  const server = createServer(async (req, res) => {
    const u = new URL(req.url, base);
    const p = u.pathname;
    const q = u.searchParams;
    st.calls.push({ path: p.replace(/\/\d{6,}\//, "/<id>/").replace(/\/img\/.*$/, "/img/<id>.jpg"), params: [...q.keys()].sort() });
    try {
      if (p === "/dialog/oauth") {
        const d = Object.fromEntries(q);
        st.dialogs.push(d);
        const back = new URL(d.redirect_uri);
        if (st.dialog === "cancel") {
          back.searchParams.set("error", "access_denied");
          back.searchParams.set("error_reason", "user_denied");
          back.searchParams.set("error_description", "Permissions error.");
        } else {
          const code = `code-${randomBytes(8).toString("hex")}`;
          st.codes.set(code, { account: st.account, redirect: d.redirect_uri });
          back.searchParams.set("code", code);
        }
        back.searchParams.set("state", d.state ?? "");
        st.redirects.push(back.toString());
        res.writeHead(302, { location: back.toString() });
        return res.end();
      }
      if (p === `/graph/${VERSION}/oauth/access_token`) {
        const c = st.codes.get(q.get("code") ?? "");
        const ok = Boolean(c) && q.get("client_id") === appId && q.get("client_secret") === appSecret && q.get("redirect_uri") === c?.redirect;
        st.exchanges.push({ params: [...q.keys()].sort(), ok });
        if (!ok) return json(res, 400, { error: { message: "Invalid verification code format.", type: "OAuthException", code: 100 } });
        st.codes.delete(q.get("code"));
        const token = `tok-${c.account}-${randomBytes(8).toString("hex")}`;
        st.tokens.set(token, c.account);
        return json(res, 200, { access_token: token, token_type: "bearer" });
      }
      const who = st.tokens.get(q.get("access_token") ?? "");
      if (p === `/graph/${VERSION}/me/assigned_instagram_accounts`) {
        if (!who) return json(res, 400, tokenError);
        const a = who === "owner" ? OWNER : OTHER;
        return json(res, 200, { data: [{ id: a.id, username: a.username }], paging: { cursors: { before: "x", after: "y" } } });
      }
      if (p === `/graph/${VERSION}/debug_token`) {
        const valid = st.tokens.has(q.get("input_token") ?? "") && !st.expired && q.get("access_token") === `${appId}|${appSecret}`;
        return json(res, 200, { data: { app_id: appId, type: "SYSTEM_USER", is_valid: valid, expires_at: 0, data_access_expires_at: 0, ...(valid ? {} : { error: { code: 190 } }) } });
      }
      const media = p.match(new RegExp(`^/graph/${VERSION}/(\\d+)/media$`));
      if (media) {
        if (!who || st.expired) return json(res, 400, tokenError);
        const owner = who === "owner" ? OWNER : OTHER;
        if (media[1] !== owner.id) return json(res, 400, { error: { message: "Unsupported get request.", type: "GraphMethodException", code: 100, error_subcode: 33 } });
        return json(res, 200, { data: st.posts.slice(0, Number(q.get("limit") ?? 25)) });
      }
      const img = p.match(/^\/img\/(\d+)\.jpg$/);
      if (img) {
        const buf = await sharp(testImageSvg(img[1])).jpeg({ quality: 80 }).toBuffer();
        res.writeHead(200, { "content-type": "image/jpeg", "content-length": buf.length });
        return res.end(buf);
      }
      st.unexpected.push(p);
      return json(res, 404, { error: { message: "Unknown path", code: 803 } });
    } catch (e) {
      st.unexpected.push(`${p} (오류 ${e?.message})`);
      return json(res, 500, { error: { code: 2 } });
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    base,
    st,
    reset() {
      st.dialog = "ok";
      st.account = "owner";
      st.expired = false;
      st.posts = defaultPosts(base);
    },
    close: () => new Promise((r) => server.close(() => r())),
  };
}

/** 코드가 부른 메타 주소의 종류(허용 목록과 비교) */
export const ALLOWED_PATHS = new Set([
  "/dialog/oauth",
  `/graph/${VERSION}/oauth/access_token`,
  `/graph/${VERSION}/me/assigned_instagram_accounts`,
  `/graph/${VERSION}/<id>/media`,
  `/graph/${VERSION}/debug_token`,
  "/img/<id>.jpg",
]);

/**
 * 토큰 옮기기 스크립트(scripts/instagram-seed.mjs)를 따로 띄워 끝날 때까지 기다린다(종료 코드 · 출력).
 * 이 프로세스가 가짜 메타 서버를 맡고 있으니 spawnSync 로 기다리면 안 된다(그동안 가짜 서버가 대답하지 못한다).
 */
export function runSeed(extraEnv, timeout = 120000) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["scripts/instagram-seed.mjs"], { env: { ...process.env, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const t = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.on("close", (status) => {
      clearTimeout(t);
      resolve({ status, stdout, stderr });
    });
  });
}
