import { Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { expect, test } from "./support/fixtures";

// The forms accept the valid entries and refuse the invalid ones (lib/schema).
// Most refusals show no message: the form gives the focus back to the invalid
// field, which proves that the validation ran before checking its effects.

const uniqueName = (prefix: string) => `${prefix} ${randomUUID().slice(0, 8)}`;

const POLL_URL = /\/poll\/[0-9a-f-]{36}$/;

const openCreationForm = async (page: Page) => {
  await page.goto("/poll/creer");
  // a hidden copy of the form can exist while the page loads
  await expect(page.getByText("Sondage libre", { exact: true })).toHaveCount(1);
};

const submitCreation = (page: Page) =>
  page.getByRole("button", { name: "Créer", exact: true }).click();

// the page of the new poll, without its "poll created" dialog
const expectPollCreated = async (page: Page, title: string) => {
  const created = page.getByRole("alertdialog", { name: "Sondage créé !" });
  await created.getByRole("button", { name: "Fermer" }).click();
  // ?created=true is removed: the dialog won't open again after a reload
  await expect(page).toHaveURL(POLL_URL);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
};

// a free poll with the default slot of the form: today, 12:00 - 13:30
const createPoll = async (
  page: Page,
  poll: { title: string; email?: string; password?: string },
) => {
  await openCreationForm(page);
  await page
    .getByRole("textbox", { name: /^Titre du sondage/ })
    .fill(poll.title);
  await page.getByRole("textbox", { name: /^Email/ }).fill(poll.email ?? "");
  await page
    .getByRole("textbox", { name: /^Mot de passe/ })
    .fill(poll.password ?? "");
  await submitCreation(page);
  await expectPollCreated(page, poll.title);
};

test("creation: invalid fields are refused, then the poll is created", async ({
  page,
}) => {
  const title = uniqueName("Création");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      sent.push(request.url());
  });

  await openCreationForm(page);
  await page
    .getByRole("radiogroup")
    .filter({ hasText: "Sondage libre" })
    .getByText("Sondage avec liste d'attente", { exact: true })
    .click();
  const titleInput = page.getByRole("textbox", { name: /^Titre du sondage/ });
  const emailInput = page.getByRole("textbox", { name: /^Email/ });
  // the number inputs have no accessible name: hours, then participants
  const numbers = page.getByRole("spinbutton");
  await expect(numbers).toHaveCount(2);

  await submitCreation(page);
  await expect(titleInput).toBeFocused();

  await titleInput.fill(title);
  await emailInput.fill("pas-un-email");
  await submitCreation(page);
  await expect(emailInput).toBeFocused();

  await emailInput.fill("");
  await numbers.nth(1).fill("");
  await submitCreation(page);
  await expect(numbers.nth(1)).toBeFocused();

  await expect(page).toHaveURL(/\/poll\/creer$/);
  expect(sent).toEqual([]);

  // the values of the number inputs are strings, converted by the schema
  await numbers.nth(0).fill("5");
  await numbers.nth(1).fill("3");
  await submitCreation(page);
  await expectPollCreated(page, title);
  await expect(page.getByText("0/3", { exact: true })).toBeVisible();
});

test("vote: refused without a name, then stored", async ({ page }) => {
  const name = uniqueName("Lily");
  await createPoll(page, { title: uniqueName("Vote") });

  await page.getByRole("button", { name: "Nouveau vote" }).click();
  const dialog = page.getByRole("dialog", { name: "Ajouter un vote" });
  const nameInput = dialog.getByRole("textbox", { name: "Nom" });
  const choice = dialog.getByRole("combobox");
  await choice.click();
  await page.getByRole("option", { name: "Oui", exact: true }).click();
  await expect(choice).toHaveText("Oui");

  const confirm = dialog.getByRole("button", { name: "Confirmer" });
  await confirm.click();
  await expect(nameInput).toBeFocused();

  await nameInput.fill(name);
  await confirm.click();
  await expect(dialog).toBeHidden();

  const expectVote = async () => {
    await expect(page.getByRole("row").filter({ hasText: name })).toBeVisible();
    // one vote, one yes: the refused one was not stored
    await expect(page.getByRole("row").filter({ hasText: "Total" })).toHaveText(
      "Total 1 1",
    );
  };
  await expectVote();
  await page.reload();
  await expectVote();
});

test("settings: password, title and slot", async ({ page }) => {
  const title = uniqueName("Réglages");
  const newTitle = uniqueName("Nouveau titre");
  await createPoll(page, { title, password: "secret-e2e" });

  // the button only has an icon, and the dialog no accessible name
  await page
    .getByRole("button")
    .filter({ has: page.locator("svg.lucide-settings") })
    .click();
  const settings = page
    .getByRole("dialog")
    .filter({ hasText: "Paramètres du sondage" });

  const password = settings.getByLabel("Mot de passe");
  await password.fill("mauvais");
  await settings.getByRole("button", { name: "Valider" }).click();
  await expect(settings.getByRole("alert")).toHaveText(
    "Mot de passe incorrect",
  );
  await password.fill("secret-e2e");
  await settings.getByRole("button", { name: "Valider" }).click();

  await settings.getByRole("button", { name: "Gérer le sondage" }).click();
  const titleInput = settings.getByRole("textbox", {
    name: /^Titre du sondage/,
  });
  const saveTitle = settings.getByRole("button", { name: "Enregistrer" });
  // not by role: the page is hidden from the accessibility tree by the dialog
  const pageTitle = page.locator("h1");
  await titleInput.fill("");
  await saveTitle.click();
  await expect(titleInput).toBeFocused();
  await expect(pageTitle).toHaveText(title);
  await titleInput.fill(newTitle);
  await saveTitle.click();
  await expect(pageTitle).toHaveText(newTitle);

  await settings.getByRole("button", { name: "Gérer les créneaux" }).click();
  await settings.getByRole("button", { name: /^Modifier le créneau/ }).click();
  const slot = page.getByRole("dialog", { name: "Modifier le créneau" });
  const slotError = slot.getByText(
    "La fin du créneau doit être après son début",
  );
  const saveSlot = slot.getByRole("button", { name: "Enregistrer" });
  await slot.getByLabel("Heure de fin").fill("11:00");
  await saveSlot.click();
  await expect(slotError).toBeVisible();
  await slot.getByLabel("Heure de fin").fill("18:45");
  await expect(slotError).toBeHidden();
  await saveSlot.click();
  await expect(slot).toBeHidden();

  await page.reload();
  await expect(page.getByRole("heading", { name: newTitle })).toBeVisible();
  await expect(
    page.getByRole("columnheader").filter({ hasText: "12:00 - 18:45" }),
  ).toBeVisible();
});

test("search by email: an invalid email is refused, the poll is found", async ({
  page,
}) => {
  const title = uniqueName("Recherche");
  const email = `e2e-${randomUUID()}@example.com`;
  await createPoll(page, { title, email });
  const pollPath = new URL(page.url()).pathname;

  await page.goto("/mes-sondages");
  const emailInput = page.getByRole("textbox", { name: "Votre email..." });
  const search = page.getByRole("button", { name: "Rechercher" });
  await emailInput.fill("pas-un-email");
  await search.click();
  await expect(emailInput).toBeFocused();
  await expect(page).toHaveURL(/\/mes-sondages$/);

  await emailInput.fill(email);
  await search.click();
  await expect(page.getByRole("link", { name: title })).toHaveAttribute(
    "href",
    pollPath,
  );
});
