import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { skipOnboarding } from "./helpers";

test("coach update: the user sends data, the coach desk makes an update, the user gets it with a code", async ({ page }) => {
  await page.goto("/");
  await skipOnboarding(page);
  await page.getByRole("button", { name: "Program", exact: true }).click();
  await page.getByRole("article").filter({ hasText: "Full body 3×" }).getByRole("button", { name: "Use this template" }).click();

  // the user's data, as they would send it
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const [backup] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export all data" }).click()]);
  const backupPath = await backup.path();

  // the coach desk: open the backup, change one exercise, add a note, download the update
  await page.goto("/#desk");
  await expect(page.getByRole("heading", { name: "Coach desk" })).toBeVisible();
  await page.getByLabel("Backup file").setInputFiles(backupPath);
  await page.getByRole("button", { name: "Fill in the coach's suggestions for next week" }).click();
  await page.getByRole("textbox", { name: "Barbell_Squat sets" }).fill("4");
  await page.getByRole("textbox", { name: "Barbell_Squat weight" }).fill("60");
  await expect(page.getByText(/changed \(was 3×5-8\)/)).toBeVisible();
  await page.getByRole("textbox", { name: "Note" }).fill("Squat a bit more this week.");
  await page.getByRole("textbox", { name: "Code" }).fill("ABCDE-FGH23");
  const [upd] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download update file" }).click()]);
  const name = upd.suggestedFilename();
  expect(name).toMatch(/^[0-9a-f]{24}\.json$/);
  const body = readFileSync((await upd.path())!, "utf8");
  expect(body).not.toContain("Squat"); // encrypted: the public file says nothing

  // the file is on the site; the user types the code
  await page.route("**/u/*.json", r => r.fulfill({ status: 404, body: "" }));
  await page.route(`**/u/${name}`, r => r.fulfill({ status: 200, contentType: "application/json", body })); // last added wins
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const card = page.getByRole("region", { name: "Your coach" });
  await card.getByRole("textbox", { name: "Code from your coach" }).fill("abcde fgh24");
  await card.getByRole("button", { name: "Get update" }).click();
  await expect(card.getByText("No update for this code yet.")).toBeVisible();
  await card.getByRole("textbox", { name: "Code from your coach" }).fill("abcde fgh23");
  await card.getByRole("button", { name: "Get update" }).click();
  const dlg = card.getByRole("dialog", { name: "Update from your coach" });
  await expect(dlg.getByText("Squat a bit more this week.")).toBeVisible();
  await expect(dlg.getByText(/Barbell Squat.*3×5-8 → 4×5-8 · 60 kg/)).toBeVisible();
  await dlg.getByRole("button", { name: "Apply" }).click();
  await expect(card.getByText("Done: your program now has your coach's changes.")).toBeVisible();
  await card.getByRole("button", { name: "Get update" }).click();
  await expect(card.getByText(/You already have your coach's latest update/)).toBeVisible();

  // the program has it
  await page.getByRole("button", { name: "Program", exact: true }).click();
  await expect(page.getByRole("button", { name: "Show Barbell Squat: photo, how-to and history" })).toContainText("4 × 5-8 reps");
});
