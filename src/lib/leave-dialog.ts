// Signing out and deleting the account: one question for both, on the account page and in the simulator. The reader's
// data leaves this browser with them unless they tick the box, so that the next person on a shared computer neither
// sees it nor takes it into their own account. The work is done by leaveAccount (profile.ts).
import "../styles/leave.css";
import { L } from "../i18n";
import { leaveAccount, onlyHere } from "./profile";
import { toast } from "./toast";

type Kind = "signout" | "delete";
const LEFT = "te-left"; // which message to show after the reload

function doneText(kind: Kind, kept: boolean) {
  if (kind === "delete") return kept
    ? L("Compte supprimé. Vos données restent dans ce navigateur.", "Account deleted. Your data stays in this browser.")
    : L("Compte supprimé. Vos données ont aussi été effacées de ce navigateur.", "Account deleted. Your data was also erased from this browser.");
  return kept
    ? L("Déconnexion faite. Vos données restent dans ce navigateur.", "Signed out. Your data stays in this browser.")
    : L("Déconnexion faite. Vos données ont été effacées de ce navigateur.", "Signed out. Your data was erased from this browser.");
}

/** Called once at start-up when a reload follows a sign-out. */
export function sayLeft() {
  try {
    const kind = sessionStorage.getItem(LEFT);
    sessionStorage.removeItem(LEFT);
    if (kind === "signout" || kind === "delete") toast(doneText(kind, false), { uniqueID: "left", duration: 8000 });
  } catch { /* private mode: the page itself shows the reader is signed out */ }
}

/** Opens the question. Resolves to true once the reader has left and their data was kept (otherwise the page reloads). */
export function askToLeave(kind: Kind): Promise<boolean> {
  const only = onlyHere(), n = only.scenarios, del = kind === "delete";
  const lost = del ? [] : [
    only.opinions ? L("Le candidat que vous suivez et votre résultat au quiz ne sont pas dans votre compte : ils seront perdus.", "The candidate you follow and your quiz result are not in your account: they will be lost.") : "",
    n ? L(`${n} scénario${n > 1 ? "s" : ""} enregistré${n > 1 ? "s" : ""} seulement dans ce navigateur ${n > 1 ? "seront perdus" : "sera perdu"}.`, `${n} scenario${n > 1 ? "s" : ""} saved only in this browser will be lost.`) : "",
    only.unsaved ? L("Le dernier enregistrement a échoué : votre compte n’a peut-être pas vos dernières modifications.", "The last save failed: your account may not have your latest changes.") : "",
  ].filter(Boolean);
  const erased = del
    ? L("Votre profil et vos scénarios seront effacés définitivement de votre compte. Vos données seront aussi effacées de ce navigateur.", "Your profile and scenarios will be erased from your account for good. Your data will also be erased from this browser.")
    : L("Votre commune, votre député, vos chiffres de budget, le candidat que vous suivez, votre résultat au quiz et vos recherches récentes seront effacés de ce navigateur. Ce qui est dans votre compte y reste.", "Your town, MP, budget figures, followed candidate, quiz result and recent searches will be erased from this browser. What is in your account stays there.");
  const kept = del
    ? L("Votre profil et vos scénarios seront effacés définitivement de votre compte. Ce qui est dans ce navigateur y reste, visible par toute personne qui l’utilise.", "Your profile and scenarios will be erased from your account for good. What is in this browser stays, visible to anyone who uses it.")
    : L("Vos données restent dans ce navigateur, visibles par toute personne qui l’utilise.", "Your data stays in this browser, visible to anyone who uses it.");

  const opener = document.activeElement as HTMLElement | null;
  const dlg = document.createElement("dialog");
  dlg.className = "leave";
  dlg.setAttribute("aria-labelledby", "leave-h");
  dlg.setAttribute("aria-describedby", "leave-d");
  dlg.innerHTML = `<form method="dialog">
    <h2 id="leave-h">${del ? L("Supprimer votre compte ?", "Delete your account?") : L("Se déconnecter ?", "Sign out?")}</h2>
    <div id="leave-d" aria-live="polite">
      <div data-if="erase"><p>${erased}</p>${lost.length ? `<ul class="leave-lost">${lost.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}</div>
      <p data-if="keep" hidden>${kept}</p>
    </div>
    <label class="leave-keep"><input type="checkbox" id="leave-keep" /> <span><b>${L("Garder mes données dans ce navigateur", "Keep my data in this browser")}</b><small>${L("À cocher seulement si personne d’autre n’utilise cet appareil.", "Only tick this if nobody else uses this device.")}</small></span></label>
    <p class="leave-msg" role="alert"></p>
    <div class="leave-acts">
      <button type="button" class="leave-go${del ? " is-danger" : ""}">${del ? L("Supprimer mon compte", "Delete my account") : L("Se déconnecter", "Sign out")}</button>
      <button type="submit" class="leave-no">${L("Annuler", "Cancel")}</button>
    </div>
  </form>`;
  document.body.append(dlg);

  return new Promise((resolve) => {
    let busy = false, left = false;
    const keep = dlg.querySelector<HTMLInputElement>("#leave-keep")!, msg = dlg.querySelector<HTMLElement>(".leave-msg")!;
    const buttons = dlg.querySelectorAll<HTMLButtonElement>("button");
    const setBusy = (on: boolean) => { busy = on; keep.disabled = on; buttons.forEach((b) => (b.disabled = on)); };
    keep.addEventListener("change", () => dlg.querySelectorAll<HTMLElement>("[data-if]").forEach((el) => (el.hidden = (el.dataset.if === "keep") !== keep.checked)));
    dlg.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });
    dlg.addEventListener("click", (e) => { if (e.target === dlg && !busy) dlg.close(); });
    dlg.addEventListener("close", () => { dlg.remove(); (opener?.isConnected ? opener : document.querySelector<HTMLElement>(`[data-ac="${kind}"], #logout`))?.focus(); resolve(left); }); // the page may have been redrawn behind
    dlg.querySelector(".leave-go")!.addEventListener("click", async () => {
      setBusy(true);
      msg.textContent = del ? L("Suppression…", "Deleting…") : L("Déconnexion…", "Signing out…");
      try {
        await leaveAccount(keep.checked, { deleteIt: del });
      } catch {
        setBusy(false);
        msg.textContent = L("La suppression a échoué : rien n’a été effacé. Réessayez, ou écrivez à contact@thirdestate.fr.", "Deletion failed: nothing was erased. Try again, or write to contact@thirdestate.fr.");
        return;
      }
      if (!keep.checked) { // pages keep answers and figures in memory: a fresh page has none of them
        try { sessionStorage.setItem(LEFT, kind); } catch { /* private mode: no message */ }
        if (location.pathname.startsWith("/simulateur/")) history.replaceState(null, "", "/simulateur"); // the address holds the scenario on screen
        location.reload();
        return;
      }
      left = true;
      dlg.close();
      toast(doneText(kind, true), { uniqueID: "left" });
    });
    dlg.showModal();
  });
}
