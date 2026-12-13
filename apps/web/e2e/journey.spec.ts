import { expect, test, type Page } from "@playwright/test";

const AGENT = `http://127.0.0.1:${process.env.E2E_AGENT_PORT ?? 4199}`;
const unique = () => Math.random().toString(36).slice(2, 8);

async function signUp(page: Page, name: string) {
  const email = `e2e-${unique()}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /^Welcome back/, level: 1 })).toBeVisible();
  return email;
}

/** picks the only real option of a select that also has a placeholder */
async function chooseFirst(page: Page, label: string) {
  const select = page.getByLabel(label, { exact: true });
  await expect(select).toBeEnabled();
  const value = await select.locator("option").nth(1).getAttribute("value");
  await select.selectOption(value!);
}

async function addAgentVersion(page: Page, endpoint: string) {
  await page.getByRole("button", { name: "Versions" }).click();
  await page.getByRole("button", { name: "New version", exact: true }).click();
  // the form starts from the latest version, so later versions only change the endpoint
  await page.getByLabel("Endpoint URL").fill(endpoint);
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/Connected · 200/)).toBeVisible();
  await page.getByRole("button", { name: /^Create v\d+$/ }).click();
  await expect(page.getByText(/Version \d+ created/)).toBeVisible();
}

async function runExperiment(
  page: Page,
  projectUrl: string,
  name: string,
  agentVersionLabel: RegExp,
) {
  await page.goto(`${projectUrl}/experiments`);
  await page.getByRole("button", { name: "New experiment" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await chooseFirst(page, "Dataset");
  await chooseFirst(page, "Dataset version");
  await chooseFirst(page, "Agent");
  const versions = page.getByLabel("Agent version", { exact: true });
  await expect(versions).toBeEnabled();
  const option = versions.locator("option", { hasText: agentVersionLabel });
  await versions.selectOption((await option.getAttribute("value"))!);
  await page.getByRole("checkbox", { name: /exact_match/ }).check();
  await page.getByRole("button", { name: "Create and start" }).click();
  await expect(page.getByText("Experiment started")).toBeVisible();
  await expect(page).toHaveURL(/\/experiments\/[0-9a-f-]{36}$/);
  await expect(page.getByText("completed", { exact: true }).first()).toBeVisible({
    timeout: 60_000,
  });
}

test("evaluate an agent, catch a regression, and compare runs", async ({ page }) => {
  await signUp(page, "Journey Tester");

  // workspace and project
  await page.getByRole("button", { name: "New workspace" }).first().click();
  await page.getByLabel("Workspace name").fill("E2E Workspace");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page
    .getByRole("main")
    .getByRole("link", { name: /E2E Workspace/ })
    .first()
    .click();
  await page.getByRole("button", { name: "New project" }).first().click();
  await page.getByLabel("Project name").fill("Support triage");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("link", { name: "Open Support triage" }).click();
  await expect(page.getByRole("heading", { name: "Support triage", level: 1 })).toBeVisible();
  const projectUrl = new URL(page.url()).pathname;

  // dataset with one immutable version of three cases
  await page.getByRole("button", { name: "New dataset" }).first().click();
  await page.getByLabel("Dataset name").fill("Tickets");
  await page.getByRole("button", { name: "Create dataset" }).click();
  await page.getByRole("button", { name: "New version", exact: true }).click();
  const cases = ["billing", "bug", "other"].map((intent, i) => ({
    externalId: `case-${i}`,
    input: { text: `ticket ${i}` },
    expected: { intent },
  }));
  await page.getByLabel("Import test cases from a file").setInputFiles({
    name: "cases.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(cases)),
  });
  await expect(page.getByRole("region", { name: "Import preview" })).toContainText(
    "cases.json: 3 cases found.",
  );
  await page.getByRole("button", { name: "Add to cases" }).click();
  await expect(page.getByText("+3 added · 3 cases in v1")).toBeVisible();
  await page.getByRole("button", { name: "Create v1" }).click();
  await expect(page.getByText("Version 1 created")).toBeVisible();

  // agent v1 answers correctly
  await page.goto(`${projectUrl}/agents`);
  await page.getByRole("button", { name: "New agent" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Triage bot");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Agent created")).toBeVisible();
  await addAgentVersion(page, `${AGENT}/good`);

  // exact-match evaluator
  await page.goto(`${projectUrl}/evaluators`);
  await page.getByRole("button", { name: "New evaluator" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill("Intent match");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Evaluator created")).toBeVisible();
  await page.getByRole("button", { name: "Versions" }).click();
  await page.getByRole("button", { name: "New version", exact: true }).click();
  await page.getByText("Exact match", { exact: true }).click();
  await expect(page.getByText("Ready to save as v1.")).toBeVisible();
  await page.getByRole("button", { name: "Create v1" }).click();
  await expect(page.getByText("Version 1 created")).toBeVisible();

  // baseline run: every case passes
  await runExperiment(page, projectUrl, "Baseline", /v1/);
  await expect(
    page.getByRole("list", { name: "Case results" }).getByText("Passed", { exact: true }),
  ).toHaveCount(3);

  // a broken agent version regresses every case
  await page.goto(`${projectUrl}/agents`);
  await addAgentVersion(page, `${AGENT}/bad`);
  await runExperiment(page, projectUrl, "Candidate", /v2/);
  await page
    .getByRole("radio", { name: "Failed checks" })
    .or(page.getByRole("button", { name: "Failed checks" }))
    .click();
  await expect(page.getByText("case-0")).toBeVisible();

  // compare: the candidate is flagged as a regression
  await page.goto(`${projectUrl}/compare`);
  const baseline = page.getByLabel("Baseline experiment");
  await baseline.selectOption(
    (await baseline.locator("option", { hasText: /^Baseline ·/ }).getAttribute("value"))!,
  );
  await page.getByRole("checkbox", { name: /Candidate/ }).check();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByText("regressed", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/3 regressed/)).toBeVisible();
});

test("change your name in account settings", async ({ page }) => {
  await signUp(page, "Settings Tester");
  await page.getByRole("button", { name: "Account options" }).first().click();
  await page.getByRole("menuitem", { name: "Account settings" }).click();
  await page.getByRole("textbox", { name: "Display name" }).fill("Renamed Tester");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name updated")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue("Renamed Tester");
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const noSidewaysScroll = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  test("navigation works and nothing scrolls sideways", async ({ page }) => {
    await signUp(page, "Phone Tester");
    expect(await noSidewaysScroll(page)).toBe(true);
    // no sidebar on phones: the account menu lives in the top bar
    await expect(page.getByRole("button", { name: "Account options" }).first()).toBeVisible();

    await page.getByRole("button", { name: "New workspace" }).first().click();
    await page.getByLabel("Workspace name").fill("Phone Workspace");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page
      .getByRole("main")
      .getByRole("link", { name: /Phone Workspace/ })
      .first()
      .click();
    await page.getByRole("button", { name: "New project" }).first().click();
    await page.getByLabel("Project name").fill("Pocket project");
    await page.getByRole("button", { name: "Create project" }).click();
    await page.getByRole("link", { name: "Open Pocket project" }).click();

    // section tabs replace the sidebar; the top bar keeps the project in view
    const sections = page.getByRole("navigation", { name: "Project sections" });
    await sections.getByRole("link", { name: "Experiments" }).click();
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs.getByRole("link", { name: "Pocket project" })).toBeVisible();
    await expect(crumbs.getByText("Experiments", { exact: true })).toBeVisible();
    expect(await noSidewaysScroll(page)).toBe(true);
  });
});
