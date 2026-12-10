import assert from "node:assert/strict";
import test from "node:test";
import { runLaunchChecks } from "../scripts/check-launch";

test("check:launch 실패 묶음: 단계는 stage 한 줄, 시트·메일은 sync, 초안은 other", async () => {
  const pre = await runLaunchChecks({ ...process.env, NEXT_PUBLIC_SITE_STAGE: "preview", GMAIL_USER: "", GMAIL_APP_PASSWORD: "", NOTIFY_EMAILS: "" });
  const stage = pre.fails.filter((f) => f.group === "stage");
  assert.equal(stage.length, 1);
  assert.match(stage[0].text, /단계가 production 이 아닙니다/);
  for (const f of pre.fails.filter((f) => f.group === "sync")) assert.match(f.text, /시트|메일|주소/);
  for (const f of pre.fails.filter((f) => /초안/.test(f.text))) assert.equal(f.group, "other");

  const open = await runLaunchChecks({ ...process.env, NEXT_PUBLIC_SITE_STAGE: "production", GMAIL_USER: "", GMAIL_APP_PASSWORD: "", NOTIFY_EMAILS: "" });
  assert.equal(open.fails.filter((f) => f.group === "stage").length, 0);
  // 단계만 다르고 나머지는 같다
  assert.equal(open.fails.length, pre.fails.length - 1);
});
