import { expect, test } from "bun:test";
import { AuthRequired, ThreadGone } from "../extension/providers/common.js";
import { t3Error } from "../extension/providers/t3.js";

test("T3 Code's JSON errors become something the user can act on", () => {
  const json = (code: string, message: string) => JSON.stringify({ _tag: "OrchestratorMcpFailure", code, message });
  const denied = t3Error(json("runtime_mode_escalation_denied", 'Thread "x" runs in full-access/default, above this caller\'s auto/default limit.'));
  expect(denied).toBeInstanceOf(AuthRequired);
  expect(denied.message).toContain("Sign in again");
  expect(t3Error(json("thread_not_found", "Gone."))).toBeInstanceOf(ThreadGone);
  expect(t3Error(json("thread_not_sendable", "This thread is read-only.")).message).toBe("This thread is read-only.");
  expect(t3Error("plain text").message).toBe("plain text");
});
