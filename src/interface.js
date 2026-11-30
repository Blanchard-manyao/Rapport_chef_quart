"use strict";
// Interface utilisateur : navigation, filtres, tableaux et graphiques.
const racineInterface = document.querySelector("#interface"),
  reglesMetier = window.ReglesMetier;
const etatInterface = {
  rapports: [],
  utilisateur: null,
  administrateur: false,
  onglet: "home",
  mois: new Date().toISOString().slice(0, 7),
  jour: "",
  debutPeriode: "",
  finPeriode: "",
  minuteurActualisation: null,
  synchronisationEnCours: false,
  versionSession: 0,
  identifiantRapportArretsSelectionne: null,
  cibleArretsSelectionnee: null,
  objectifProduction: Number(localStorage.getItem("rapport-cq-production-objective")) || 0,
};
const selectionner = (s, root = document) => root.querySelector(s),
  echapperTexteHtml = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const formaterDate = (x) =>
  x ? new Date(x + "T00:00:00").toLocaleDateString("fr-FR") : "";
// jetonFiltreDate : traduit le filtre de dates en suffixe lisible pour le fichier exporté.
function jetonFiltreDate(datePrecise = "") {
  const compact = (date) => String(date || "").replaceAll("-", "");
  if (datePrecise) return compact(datePrecise);
  if (etatInterface.debutPeriode || etatInterface.finPeriode)
    return `${compact(etatInterface.debutPeriode) || "sans-debut"}_au_${compact(etatInterface.finPeriode) || "sans-fin"}`;
  if (etatInterface.mois && etatInterface.jour) return compact(`${etatInterface.mois}-${etatInterface.jour}`);
  if (etatInterface.mois) return compact(etatInterface.mois);
  return "toutes-dates";
}
window.addEventListener("focus", () => {
  const password = selectionner("#formulaireConnexion input[name='motDePasse']");
  if (password && document.activeElement !== password)
    password.focus({ preventScroll: true });
  if (etatInterface.administrateur && etatInterface.onglet === "home" && !document.querySelector(".fenetre-modale"))
    actualiserDonneesAdmin();
});
function afficherNotification(s) {
  const e = document.createElement("div");
  e.className = "notification";
  e.textContent = s;
  document.body.append(e);
  setTimeout(() => e.remove(), 3200);
}
let minuteurRelanceSynchronisation = null;
function programmerRelanceSynchronisation() {
  if (minuteurRelanceSynchronisation) return;
  minuteurRelanceSynchronisation = setTimeout(() => {
    minuteurRelanceSynchronisation = null;
    synchroniserEnAttente(true);
  }, 30000);
}
async function synchroniserEnAttente(notifier = false) {
  if (!etatInterface.utilisateur || !navigator.onLine || etatInterface.synchronisationEnCours) return;
  etatInterface.synchronisationEnCours = true;
  try {
    const result = await rapportQuart.synchroniserRapportsDistants({ automatic: true });
    if (result.queued) {
      if (notifier) afficherNotification("La connexion est instable. Les rapports restent en attente de synchronisation.");
      programmerRelanceSynchronisation();
    } else {
      if (minuteurRelanceSynchronisation) clearTimeout(minuteurRelanceSynchronisation);
      minuteurRelanceSynchronisation = null;
      if (notifier && result.synced) afficherNotification(`${result.synced} rapport(s) synchronisé(s) automatiquement.`);
    }
  } catch (error) {
    console.error("Synchronisation automatique impossible :", error);
  } finally {
    etatInterface.synchronisationEnCours = false;
  }
}
window.addEventListener("online", () => synchroniserEnAttente(true));
async function rechargerDonnees(versionAttendue = etatInterface.versionSession) {
  const x = await rapportQuart.chargerDonneesInitiales();
  if (versionAttendue !== etatInterface.versionSession) return false;
  etatInterface.rapports = x.reports || [];
  etatInterface.causesArret = x.stopCauses || {};
  etatInterface.utilisateurs = x.users || [];
  etatInterface.administrateurInitialise = x.adminSet;
  etatInterface.cleRecuperation = x.recoveryKey;
  etatInterface.cleInitialisationAdministrateur = x.recoveryKeyForSetup;
  return true;
}
let actualisationEnCours = false;
// Actualise l’interface admin quand un autre processus a enregistré un rapport.
async function actualiserDonneesAdmin() {
  if (!etatInterface.administrateur || actualisationEnCours || document.querySelector(".fenetre-modale")) return;
  actualisationEnCours = true;
  const previousReports = JSON.stringify(etatInterface.rapports);
  try {
    await rechargerDonnees();
    if (etatInterface.administrateur && JSON.stringify(etatInterface.rapports) !== previousReports) afficherEcran();
  } catch (error) {
    console.error("Actualisation des rapports impossible :", error);
  } finally {
    actualisationEnCours = false;
  }
}
function afficherConnexion(refocaliserApresConnexion = false) {
  racineInterface.innerHTML = `<main class="connexion panneau">
    <h1>Rapport Chef de Quart</h1>
    <p class="discret">Connexion</p>
    <form id="formulaireConnexion">
      <label class="champ">Profil
        <select name="profil">
          <option value="A">Équipe A — ${echapperTexteHtml(reglesMetier.EQUIPES.A)}</option>
          <option value="B">Équipe B — ${echapperTexteHtml(reglesMetier.EQUIPES.B)}</option>
          <option value="C">Équipe C — ${echapperTexteHtml(reglesMetier.EQUIPES.C)}</option>
          <option value="D">Équipe D — ${echapperTexteHtml(reglesMetier.EQUIPES.D)}</option>
          <option value="Administrateur">Administrateur</option>
        </select>
      </label>
      <label class="champ">Mot de passe
        <span class="champ-mot-de-passe"><input name="motDePasse" type="password" required maxlength="64" autocomplete="current-password"><button type="button" id="visibiliteMotDePasse" class="bouton-visibilite-mot-de-passe" aria-label="Afficher le mot de passe" aria-pressed="false" title="Afficher le mot de passe"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg></button></span>
        <span class="erreur-champ" id="messageConnexion" aria-live="polite"></span>
      </label>
      <label class="champ" id="conteneurConfirmation">Confirmer le mot de passe
        <input name="confirmation" type="password" maxlength="64" autocomplete="new-password">
      </label>
      <div class="actions actions-connexion">
        <button type="submit">Se connecter</button>
        <button type="button" id="motDePasseOublie" class="secondaire">Mot de passe oublié ?</button>
      </div>
    </form>
  </main>`;
  const form = selectionner("#formulaireConnexion"),
    profil = form.elements.profil;
  const motDePasse = form.elements.motDePasse,
    boutonVisibilite = selectionner("#visibiliteMotDePasse", form);
  boutonVisibilite.onclick = () => {
    const visible = motDePasse.type === "password";
    motDePasse.type = visible ? "text" : "password";
    boutonVisibilite.setAttribute("aria-pressed", String(visible));
    boutonVisibilite.setAttribute(
      "aria-label",
      visible ? "Masquer le mot de passe" : "Afficher le mot de passe",
    );
    boutonVisibilite.title = visible ? "Masquer le mot de passe" : "Afficher le mot de passe";
    motDePasse.focus({ preventScroll: true });
  };
  const mode = () => {
    const admin = profil.value === "Administrateur",
      exists = etatInterface.utilisateurs.includes(profil.value);
    selectionner("#conteneurConfirmation").classList.toggle("masque", exists);
    const confirmation = selectionner("#conteneurConfirmation").querySelector("input");
    confirmation.required = !exists;
    confirmation.disabled = exists;
    if (exists) confirmation.value = "";
    selectionner("#messageConnexion").textContent = admin
      ? etatInterface.administrateurInitialise
        ? "Connectez-vous pour ouvrir le tableau de bord administrateur."
        : "Première connexion : le compte administrateur doit être initialisé avec la clé de récupération."
      : exists
        ? ""
        : "Première utilisation : choisissez et confirmez un mot de passe (6 caractères minimum).";
  };
  profil.onchange = mode;
  mode();
  const focusPassword = () => {
    const password = form.elements.motDePasse;
    if (!password.isConnected) return;
    window.focus();
    password.focus({ preventScroll: true });
    rapportQuart.activerApplication()
      .catch(() => false)
      .then(() => {
        if (!password.isConnected) return;
        window.focus();
        password.focus({ preventScroll: true });
      });
  };
  requestAnimationFrame(focusPassword);
  if (refocaliserApresConnexion) {
    setTimeout(focusPassword, 100);
    setTimeout(focusPassword, 350);
    setTimeout(focusPassword, 700);
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const sessionVersion = ++etatInterface.versionSession;
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Connexion…";
    const f = new FormData(form);
    let res;
    try {
      res = await rapportQuart.connecterUtilisateur({
        user: f.get("profil"),
        password: f.get("motDePasse"),
        confirmation: f.get("confirmation"),
        recoveryKey: etatInterface.administrateurInitialise ? "" : etatInterface.cleInitialisationAdministrateur,
      });
    } catch (error) {
      selectionner("#messageConnexion").textContent = `Connexion impossible : ${error.message}`;
      submitButton.disabled = false;
      submitButton.textContent = "Se connecter";
      return;
    }
    if (!res.ok) {
      selectionner("#messageConnexion").textContent = res.message;
      submitButton.disabled = false;
      submitButton.textContent = "Se connecter";
      return;
    }
    etatInterface.utilisateur = res.user;
    etatInterface.administrateur = res.user === "Administrateur";
    etatInterface.onglet = "home";
    window.utilisateurActif = etatInterface.utilisateur;
    try {
      if (!(await rechargerDonnees(sessionVersion))) return;
    } catch (error) {
      etatInterface.utilisateur = null;
      etatInterface.administrateur = false;
      window.utilisateurActif = null;
      await rapportQuart.deconnecterUtilisateur();
      selectionner("#messageConnexion").textContent = `Connexion interrompue : ${error.message}`;
      submitButton.disabled = false;
      submitButton.textContent = "Se connecter";
      return;
    }
    if (etatInterface.administrateur && !etatInterface.minuteurActualisation)
      etatInterface.minuteurActualisation = setInterval(actualiserDonneesAdmin, 5000);
    afficherEcran();
    afficherNotification(res.first ? "Mot de passe initialisé." : "Connexion établie.");
    synchroniserEnAttente(false);
  };
  selectionner("#motDePasseOublie").onclick = () => dialogueReinitialisationMotDePasse(profil.value);
}
function dialogueReinitialisationMotDePasse(user) {
  if (user === "Administrateur") {
    afficherNotification(
      "Pour réinitialiser l’administrateur, utilisez la clé de récupération au premier paramétrage.",
    );
    return;
  }
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="fenetre-modale"><section class="panneau"><h2>Réinitialiser le mot de passe</h2><form id="formulaireReinitialisation"><label class="champ">Équipe<select name="profil">${Object.keys(
      reglesMetier.EQUIPES,
    )
      .map(
        (t) =>
          `<option value="${t}" ${t === user ? "selected" : ""}>Équipe ${t}</option>`,
      )
      .join(
        "",
      )}</select></label><label class="champ">Clé de récupération<input name="cleRecuperation" required></label><label class="champ">Nouveau mot de passe<input name="nouveau" type="password" minlength="6" maxlength="64" required></label><label class="champ">Confirmer le mot de passe<input name="confirmation" type="password" required></label><p id="erreurReinitialisation" class="discret"></p><div class="actions"><button>Réinitialiser</button><button type="button" class="secondaire" onclick="this.closest('.fenetre-modale').remove()">Annuler</button></div></form></section></div>`,
  );
  selectionner("#formulaireReinitialisation").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await rapportQuart.reinitialiserMotDePasseEquipe({
        user: f.get("profil"),
        recoveryKey: f.get("cleRecuperation"),
        next: f.get("nouveau"),
        confirmation: f.get("confirmation"),
      });
      document.querySelector(".fenetre-modale").remove();
      await rechargerDonnees();
      afficherConnexion();
      afficherNotification("Mot de passe réinitialisé.");
    } catch (x) {
      selectionner("#erreurReinitialisation").textContent = x.message;
    }
  };
}
function afficherStructureApplication() {
  const rangeActive = Boolean(etatInterface.debutPeriode || etatInterface.finPeriode);
  const tabs = etatInterface.administrateur
    ? [["home", "Tableau de bord"], ["reports", "Rapports enregistrés"], ["stops", "Temps d’arrêt par zone"]]
    : [["home", "Tableau de bord"], ["history", "Historique et rapports"], ["stops", "Temps d’arrêt par zone"]];
  const [year, month] = etatInterface.mois.split("-").map(Number),
    count = Number.isFinite(year) && month ? new Date(year, month, 0).getDate() : 31,
    showFilters = Boolean(etatInterface.utilisateur);
  const titles = {
    home: "Tableau de bord",
    create: "Créer un rapport",
    reports: "Rapports enregistrés",
    history: "Historique et rapports",
    stops: "Temps d’arrêt par zone",
  };
  const equipeActions = etatInterface.administrateur
    ? ""
    : '<button id="changerEquipe" class="secondaire">Changer d’équipe</button>';
  const peutSynchroniser = etatInterface.administrateur || ["A", "B", "C", "D"].includes(etatInterface.utilisateur);
  return `<div class="coquille"><aside class="barre-laterale"><div class="usine">EXAT Missehi<br><small>Rapport de quart</small></div>${etatInterface.administrateur ? '<button id="configurerSynchronisation" class="secondaire">Configurer l’accès au portail</button>' : ""}${peutSynchroniser ? '<button id="synchroniserRapports" class="bouton-synchronisation">⇧ Synchroniser les rapports</button>' : ""}${tabs.map(([k, t]) => `<button data-onglet="${k}" class="${etatInterface.onglet === k ? "actif" : ""}">${t}</button>`).join("")}${equipeActions}<button id="motDePasse" class="secondaire">Changer le mot de passe</button><button id="deconnexion" class="deconnexion">Déconnexion</button></aside><section class="principal"><header class="entete ${etatInterface.administrateur ? "entete-admin" : ""}"><h1>${titles[etatInterface.onglet]}</h1>${
    showFilters
      ? `<div class="filtres"><label>Mois <input id="mois" type="month" lang="fr-FR" value="${etatInterface.mois}" ${rangeActive ? "disabled" : ""}></label><label>Jour <select id="jour" ${rangeActive ? "disabled" : ""}><option value="">Tous les jours</option>${Array.from(
          { length: count },
          (_, i) => String(i + 1).padStart(2, "0"),
        )
          .map(
            (d) =>
              `<option value="${d}" ${etatInterface.jour === d ? "selected" : ""}>${d}</option>`,
          )
          .join(
            "",
          )}</select></label>${etatInterface.administrateur ? `<fieldset class="filtre-periode"><legend>Période</legend><label>Du <input id="debutPeriode" type="date" lang="fr-FR" value="${etatInterface.debutPeriode}"></label><label>Au <input id="finPeriode" type="date" lang="fr-FR" value="${etatInterface.finPeriode}"></label>${rangeActive ? '<button type="button" id="effacerPeriode" class="secondaire">Effacer</button>' : ""}</fieldset>` : ""}<button id="actualiser" class="secondaire">Actualiser</button></div>`
      : ""
  }</header><main class="contenu" id="vue"></main></section></div>`;
}
function afficherEcran() {
  racineInterface.innerHTML = afficherStructureApplication();
  document.querySelectorAll("[data-onglet]").forEach(
    (b) =>
      (b.onclick = () => {
        etatInterface.onglet = b.dataset.onglet;
        afficherEcran();
      }),
  );
  selectionner("#deconnexion").onclick = () => confirmerFermetureSession(
    "Voulez-vous vraiment vous déconnecter ?",
  );
  selectionner("#motDePasse").onclick = dialogueMotDePasse;
  if (selectionner("#synchroniserRapports"))
    selectionner("#synchroniserRapports").onclick = dialogueSynchronisationDistante;
  if (selectionner("#configurerSynchronisation"))
    selectionner("#configurerSynchronisation").onclick = dialogueConfigurationSynchronisation;
  if (!etatInterface.administrateur)
    selectionner("#changerEquipe").onclick = () => confirmerFermetureSession(
      "Voulez-vous vous déconnecter pour changer d’équipe ?",
    );
  if (selectionner("#actualiser"))
    selectionner("#actualiser").onclick = async () => {
      await rechargerDonnees();
      afficherEcran();
    };
  if (selectionner("#mois"))
    selectionner("#mois").onchange = (e) => {
      etatInterface.mois = e.target.value;
      etatInterface.jour = "";
      afficherEcran();
    };
  if (selectionner("#jour"))
    selectionner("#jour").onchange = (e) => {
      etatInterface.jour = e.target.value;
      afficherEcran();
    };
  if (selectionner("#debutPeriode")) selectionner("#debutPeriode").onchange = (e) => {
      etatInterface.debutPeriode = e.target.value;
      if (etatInterface.finPeriode && etatInterface.debutPeriode > etatInterface.finPeriode)
        etatInterface.finPeriode = etatInterface.debutPeriode;
      afficherEcran();
    };
  if (selectionner("#finPeriode")) selectionner("#finPeriode").onchange = (e) => {
      etatInterface.finPeriode = e.target.value;
      if (etatInterface.debutPeriode && etatInterface.finPeriode < etatInterface.debutPeriode)
        etatInterface.debutPeriode = etatInterface.finPeriode;
      afficherEcran();
    };
  if (selectionner("#effacerPeriode"))
    selectionner("#effacerPeriode").onclick = () => {
      etatInterface.debutPeriode = "";
      etatInterface.finPeriode = "";
      afficherEcran();
    };
  const view = selectionner("#vue");
  (
    ({
      home: afficherAccueil,
      create: afficherCreation,
      reports: afficherRapports,
      history: afficherHistorique,
      stops: afficherVueArrets,
    })[etatInterface.onglet] || afficherCreation
  )(view);
  if (selectionner("#demarrerRapport"))
    selectionner("#demarrerRapport").onclick = () => creerRapport();
  if (etatInterface.identifiantRapportArretsSelectionne && etatInterface.cibleArretsSelectionnee) {
    const target = selectionner(`#${etatInterface.cibleArretsSelectionnee}`);
    if (target) afficherArrets(etatInterface.identifiantRapportArretsSelectionne, etatInterface.cibleArretsSelectionnee);
  }
}
async function fermerSession() {
  const sessionVersion = ++etatInterface.versionSession;
  if (etatInterface.minuteurActualisation) clearInterval(etatInterface.minuteurActualisation);
  etatInterface.minuteurActualisation = null;
  etatInterface.utilisateur = null;
  etatInterface.administrateur = false;
  etatInterface.onglet = "home";
  etatInterface.rapports = [];
  etatInterface.debutPeriode = "";
  etatInterface.finPeriode = "";
  window.utilisateurActif = null;
  document.querySelectorAll(".fenetre-modale, .tiroir-synthese, .menu-ligne").forEach((el) => el.remove());
  try {
    await rapportQuart.deconnecterUtilisateur();
  } catch (error) {
    console.error("Fermeture de session interrompue :", error);
  } finally {
    if (sessionVersion === etatInterface.versionSession) afficherConnexion(true);
  }
}
// Confirmation intégrée : une boîte native pouvait conserver le focus clavier
// après sa fermeture et empêcher la saisie du mot de passe dans Electron.
function confirmerFermetureSession(message) {
  const modal = document.createElement("div");
  modal.className = "fenetre-modale fenetre-confirmation-session";
  modal.innerHTML = `<section class="panneau"><h2>Fermer la session</h2><p>${echapperTexteHtml(message)}</p><div class="actions"><button type="button" class="confirmation-session">Se déconnecter</button><button type="button" class="secondaire annuler-session">Annuler</button></div></section>`;
  document.body.append(modal);
  modal.querySelector(".annuler-session").onclick = () => modal.remove();
  modal.querySelector(".confirmation-session").onclick = async () => {
    modal.remove();
    await fermerSession();
  };
  modal.querySelector(".confirmation-session").focus();
}
function dialogueMotDePasse() {
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="fenetre-modale"><section class="panneau"><h2>Changer le mot de passe</h2><form id="formulaireMotDePasse"><label class="champ">Mot de passe actuel<input name="actuel" type="password" required maxlength="64"></label><label class="champ">Nouveau mot de passe<input name="nouveau" type="password" required maxlength="64"></label><label class="champ">Confirmer le nouveau mot de passe<input name="confirmation" type="password" required maxlength="64"></label><div class="actions"><button>Enregistrer</button><button type="button" class="secondaire" onclick="this.closest('.fenetre-modale').remove()">Annuler</button></div><p class="discret" id="erreurMotDePasse"></p></form></section></div>`,
  );
  selectionner("#formulaireMotDePasse").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (f.get("nouveau") !== f.get("confirmation")) {
      selectionner("#erreurMotDePasse").textContent =
        "Les deux mots de passe sont différents.";
      return;
    }
    try {
      await rapportQuart.changerMotDePasse({
        current: f.get("actuel"),
        next: f.get("nouveau"),
      });
      document.querySelector(".fenetre-modale").remove();
      await rechargerDonnees();
      afficherNotification("Mot de passe modifié.");
    } catch (x) {
      selectionner("#erreurMotDePasse").textContent = x.message;
    }
  };
}
function dialogueSynchronisationDistante() {
  const rapportsUtilisateur = etatInterface.administrateur
    ? etatInterface.rapports
    : etatInterface.rapports.filter((rapport) => rapport.equipe === etatInterface.utilisateur);
  const total = rapportsUtilisateur.length;
  const modal = document.createElement("div");
  modal.className = "fenetre-modale";
  const portee = etatInterface.administrateur ? "tous les rapports locaux" : `les rapports de l’équipe ${etatInterface.utilisateur}`;
  modal.innerHTML = `<section class="panneau"><h2>Synchroniser les rapports</h2><p>${total} rapport(s) (${portee}) seront envoyés au portail dès que la connexion sera disponible. Hors connexion, la demande est conservée sur ce poste et sera reprise automatiquement. Les accès restent chiffrés sur ce poste ; les chefs de quart n’ont rien à saisir.</p><form id="formulaireSynchronisation"><p class="discret" id="etatSynchronisation"></p><div class="actions"><button type="submit" ${total ? "" : "disabled"}>Synchroniser ${total} rapport(s)</button>${etatInterface.administrateur ? '<button type="button" class="secondaire" id="ouvrirConfigurationDepuisSync">Configurer les accès</button>' : ""}<button type="button" class="secondaire" onclick="this.closest('.fenetre-modale').remove()">Fermer</button></div></form></section>`;
  document.body.append(modal);
  const form = modal.querySelector("#formulaireSynchronisation");
  const status = modal.querySelector("#etatSynchronisation");
  const submit = form.querySelector('button[type="submit"]');
  const ouvrirConfiguration = modal.querySelector("#ouvrirConfigurationDepuisSync");
  if (ouvrirConfiguration) ouvrirConfiguration.onclick = () => { modal.remove(); dialogueConfigurationSynchronisation(); };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!etatInterface.administrateur && !["A", "B", "C", "D"].includes(etatInterface.utilisateur)) {
      modal.remove();
      return;
    }
    if (etatInterface.synchronisationEnCours) return;
    etatInterface.synchronisationEnCours = true;
    submit.disabled = true;
    status.textContent = navigator.onLine ? "Synchronisation en cours…" : "Mise en attente jusqu’au retour de la connexion…";
    try {
      const result = await rapportQuart.synchroniserRapportsDistants({ offline: !navigator.onLine });
      if (result.queued) {
        status.textContent = `${result.synced} rapport(s) déjà envoyé(s) sur ${result.total}. Le reste est en attente et sera synchronisé automatiquement au retour de la connexion.`;
        submit.textContent = "Synchronisation en attente";
        if (navigator.onLine) programmerRelanceSynchronisation();
      } else {
        status.textContent = `${result.synced} rapport(s) synchronisé(s) sur ${result.total}.`;
        submit.textContent = "Synchronisation terminée";
      }
      submit.disabled = true;
    } catch (error) {
      status.textContent = error.message || "Synchronisation impossible.";
      submit.disabled = !etatInterface.rapports.length;
    } finally {
      etatInterface.synchronisationEnCours = false;
    }
  };
}
function dialogueConfigurationSynchronisation() {
  if (!etatInterface.administrateur) return;
  const modal = document.createElement("div");
  modal.className = "fenetre-modale";
  modal.innerHTML = `<section class="panneau"><h2>Configurer la synchronisation</h2><p>À faire une seule fois par poste. Windows chiffre les accès du portail ; les chefs de quart ne les verront pas et n’auront pas à les saisir.</p><form id="formulaireConfigurationSynchronisation"><label class="champ">Identifiant administrateur du portail<input name="username" required maxlength="100" autocomplete="username"></label><label class="champ">Mot de passe du portail<input name="password" type="password" required maxlength="128" autocomplete="current-password"></label><p class="discret" id="etatConfigurationSynchronisation"></p><div class="actions"><button type="submit">Enregistrer les accès chiffrés</button><button type="button" class="secondaire" onclick="this.closest('.fenetre-modale').remove()">Annuler</button></div></form></section>`;
  document.body.append(modal);
  const form = modal.querySelector("#formulaireConfigurationSynchronisation");
  const status = modal.querySelector("#etatConfigurationSynchronisation");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const username = String(form.elements.username.value || "").trim();
    const password = String(form.elements.password.value || "");
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    status.textContent = "Enregistrement sécurisé…";
    try {
      await rapportQuart.configurerIdentifiantsSynchronisation({ username, password });
      form.reset();
      status.textContent = "Accès enregistrés de manière chiffrée sur ce poste. Les demandes en attente seront reprises automatiquement.";
      submit.textContent = "Accès enregistrés";
      synchroniserEnAttente(true);
    } catch (error) {
      form.elements.password.value = "";
      status.textContent = error.message || "Impossible d’enregistrer les accès.";
      submit.disabled = false;
    }
  };
  form.elements.username.focus();
}
// periode : applique les filtres de date et respecte l’historique complet des équipes.
function rapportsPeriode() {
  if (!etatInterface.administrateur && etatInterface.onglet === "history") return etatInterface.rapports;
  const ranged = Boolean(etatInterface.debutPeriode || etatInterface.finPeriode);
  return etatInterface.rapports.filter((r) => {
    const date = String(r.date || "");
    if (ranged)
      return (!etatInterface.debutPeriode || date >= etatInterface.debutPeriode) &&
        (!etatInterface.finPeriode || date <= etatInterface.finPeriode);
    return date.startsWith(etatInterface.mois) &&
      (!etatInterface.jour || date.slice(8, 10) === etatInterface.jour);
  });
}
// arretsDuRapport : rassemble les arrêts du rapport et ceux de ses trois séchoirs.
function arretsDuRapport(r) {
  return [
    ...(r.stops || []).map((s) => {
      const legacyDryer = String(s.zone || "").match(/^Séchoir ([123])$/i);
      return legacyDryer
        ? { ...s, zone: "Séchage", equipment: s.equipment || `Séchoir ${legacyDryer[1]}` }
        : s;
    }),
    ...(r.drying?.sechoirs || []).flatMap((x) =>
      (x.stops || []).map((s) => ({ ...s, zone: "Séchage", equipment: s.equipment || `Séchoir ${x.number}` })),
    ),
  ].map((s) => ({
    ...s,
    minutes: reglesMetier.dureeArret(s, r.quart),
    date: r.date,
    quart: r.quart,
    equipe: r.equipe,
    id: r.id,
  }));
}
function tousLesArrets(rs = rapportsPeriode()) {
  return rs.flatMap(arretsDuRapport);
}
function calculerSomme(a) {
  return a.reduce((n, x) => n + (Number(x) || 0), 0);
}
function courbeProduction(reports, mode = "day") {
  const year = etatInterface.mois.slice(0, 4),
    chartReports =
      mode === "month"
        ? etatInterface.rapports.filter((r) => String(r.date || "").startsWith(year))
        : reports,
    dates =
      mode === "month"
        ? [...new Set(chartReports.map((r) => String(r.date).slice(0, 7)))].sort()
        : [...new Set(chartReports.map((r) => r.date))].sort();
  if (!dates.length)
    return '<p class="discret">Aucune production enregistrée pour cette période.</p>';

  const equipes = Object.keys(reglesMetier.EQUIPES);
  const colors = ["#2563eb", "#f59e0b", "#FF2C2C", "#16a34a"];
  const values = equipes.map((equipe) =>
    dates.map((date) =>
      calculerSomme(
        chartReports
          .filter((r) => String(r.date || "").startsWith(date) && r.equipe === equipe)
          .map((r) => r.production?.paniers),
      ),
    ),
  );
  const max = Math.max(1, etatInterface.objectifProduction, ...values.flat());
  const width = Math.max(720, dates.length * 48);
  const height = 260;
  const left = 58;
  const right = width - 18;
  const top = 18;
  const bottom = 218;
  const xAt = (index) =>
    dates.length === 1
      ? (left + right) / 2
      : left + (index / (dates.length - 1)) * (right - left);
  const yAt = (value) => bottom - (value / max) * (bottom - top);
  const compact = (value) => Math.round(value).toLocaleString("fr-FR");

  const grid = Array.from({ length: 5 }, (_, index) => {
    const value = (max / 4) * index;
    const y = yAt(value);
    return `<g class="grille-graphique"><line x1="${left}" y1="${y}" x2="${right}" y2="${y}"/><text x="${left - 8}" y="${y + 4}" text-anchor="end">${compact(value)}</text></g>`;
  }).join("");

  const series = values
    .map((points, equipeIndex) => {
      const coords = points.map((value, index) => [xAt(index), yAt(value)]);
      const path =
        coords.length === 1
          ? `M${coords[0][0]},${coords[0][1]}`
          : coords.slice(1).reduce((commands, [x, y], index) => {
              const [previousX, previousY] = coords[index];
              const controlOffset = (x - previousX) / 3;
              return `${commands} C${previousX + controlOffset},${previousY} ${x - controlOffset},${y} ${x},${y}`;
            }, `M${coords[0][0]},${coords[0][1]}`);
      const markers = coords
        .map(
          ([x, y], index) =>
          `<circle cx="${x}" cy="${y}" r="4" fill="${colors[equipeIndex]}"><title>Équipe ${equipes[equipeIndex]} · ${dates[index]} : ${compact(points[index])} colis</title></circle>`,
        )
        .join("");
      return `<g class="serie-graphique"><path d="${path}" stroke="${colors[equipeIndex]}"/>${markers}</g>`;
    })
    .join("");

  const labels = dates
    .map(
      (date, index) =>
        `<text class="date-graphique" x="${xAt(index)}" y="244" text-anchor="middle">${mode === "month" ? new Date(`${date}-01T00:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" }) : date.slice(8, 10)}</text>`,
    )
    .join("");
  const objectif = etatInterface.objectifProduction > 0 ? `<line class="ligne-objectif" x1="${left}" y1="${yAt(etatInterface.objectifProduction)}" x2="${right}" y2="${yAt(etatInterface.objectifProduction)}"/><text class="etiquette-objectif" x="${right-2}" y="${yAt(etatInterface.objectifProduction)-5}" text-anchor="end">Objectif ${etatInterface.objectifProduction.toLocaleString("fr-FR")}</text>` : "";
  const legend = equipes
    .map(
      (equipe, index) =>
        `<span><i style="background:${colors[index]}"></i>Équipe ${equipe}</span>`,
    )
    .join("");

  return `<div class="graphique-ligne-avec-legende"><div class="conteneur-graphique-ligne"><svg class="graphique-ligne" style="min-width:${width}px" viewBox="0 0 ${width} ${height}" role="img" aria-label="Évolution de la production par équipe ${mode === "month" ? "par mois" : "par jour"}">${grid}${objectif}${series}${labels}</svg></div><div class="legende">${legend}</div></div>`;
}
function graphiqueComparaisonQuarts(reports) {
  const equipes = Object.keys(reglesMetier.EQUIPES), quarts = ["23h-07h", "07h-15h", "15h-23h"];
  const rapportsDates = [...new Set(reports.map(r => r.date).filter(Boolean))].sort();
  let dates = rapportsDates;
  if (etatInterface.debutPeriode || etatInterface.finPeriode) {
    const debut = etatInterface.debutPeriode || rapportsDates[0], fin = etatInterface.finPeriode || rapportsDates.at(-1);
    const duree = debut && fin ? Math.floor((Date.parse(`${fin}T00:00:00`) - Date.parse(`${debut}T00:00:00`)) / 86400000) + 1 : 0;
    if (duree > 0 && duree <= 3) dates = Array.from({ length: duree }, (_, i) => new Date(Date.parse(`${debut}T00:00:00`) + i*86400000).toISOString().slice(0,10));
  } else if (etatInterface.jour) dates = [`${etatInterface.mois}-${etatInterface.jour}`];
  const donnees = dates.flatMap(date => quarts.flatMap(quart => equipes.map(equipe => ({ date, quart, equipe, valeur: calculerSomme(reports.filter(r => r.date === date && r.quart === quart && r.equipe === equipe).map(r => r.production?.paniers)) })).filter(x => x.valeur > 0)));
  const maximum = Math.max(1, etatInterface.objectifProduction, ...donnees.map(x => x.valeur));
  const largeur = Math.max(650, dates.length * 250), hauteur = 290, gauche = 62, droite = largeur - 18, haut = 24, bas = 220;
  const y = valeur => bas - valeur / maximum * (bas - haut);
  const grille = Array.from({ length: 5 }, (_, i) => { const valeur = maximum*i/4, position = y(valeur); return `<g class="grille-graphique"><line x1="${gauche}" y1="${position}" x2="${droite}" y2="${position}"/><text x="${gauche-8}" y="${position+4}" text-anchor="end">${Math.round(valeur).toLocaleString("fr-FR")}</text></g>`; }).join("");
  const groupes = dates.flatMap((date, di) => quarts.map((quart, qi) => ({ date, di, quart, qi }))), pas = (droite-gauche)/groupes.length, points = [];
  const bandes = groupes.map(g => {
    const groupe = donnees.filter(d => d.date === g.date && d.quart === g.quart), bw = Math.max(6, Math.min(26, (pas-8)/Math.max(1,groupe.length)-3));
    const bars = groupe.map((d,j) => {
      const x=gauche+g.di*3*pas+g.qi*pas+pas/2+(j-(groupe.length-1)/2)*(bw+3)-bw/2, cx=x+bw/2, top=y(d.valeur); points.push([cx,top]);
      return `<g><rect x="${x}" y="${top}" width="${bw}" height="${bas-top}" rx="3" fill="${["#2563eb","#f59e0b","#ff2c2c","#16a34a"][equipes.indexOf(d.equipe)]}"><title>${formaterDate(d.date)} · ${d.quart} · Équipe ${d.equipe} : ${d.valeur.toLocaleString("fr-FR")} colis</title></rect>${bas-top>18 ? `<text class="code-equipe-bande" x="${cx}" y="${Math.min(bas-4,top+14)}" text-anchor="middle">${d.equipe}</text>` : ""}</g>`;
    }).join("");
    const separateur = g.qi===2 && g.di<dates.length-1 ? `<line class="separateur-jour-graphique" x1="${gauche+(g.di+1)*3*pas}" y1="${haut-8}" x2="${gauche+(g.di+1)*3*pas}" y2="${bas+40}"/>` : "";
    return `${bars}${separateur}<text class="date-graphique" x="${gauche+g.di*3*pas+g.qi*pas+pas/2}" y="239" text-anchor="middle">${g.quart}</text>${g.qi===1 ? `<text class="date-graphique" x="${gauche+g.di*3*pas+1.5*pas}" y="257" text-anchor="middle">${formaterDate(g.date)}</text>` : ""}`;
  }).join("");
  const trace = points.length>1 ? `M${points[0][0]},${points[0][1]} ${points.slice(1).map(([x,yy],i)=>{ const [px,py]=points[i],mid=(px+x)/2; return `C${mid},${py} ${mid},${yy} ${x},${yy}`; }).join(" ")}` : "";
  const courbe = trace ? `<path class="courbe-sommets-barres" d="${trace}"/>${points.map(([x,yy])=>`<circle class="point-sommet-barre" cx="${x}" cy="${yy}" r="3.5"/>`).join("")}` : "";
  const objectif = etatInterface.objectifProduction>0 ? `<line class="ligne-objectif" x1="${gauche}" y1="${y(etatInterface.objectifProduction)}" x2="${droite}" y2="${y(etatInterface.objectifProduction)}"/><text class="etiquette-objectif" x="${droite-2}" y="${y(etatInterface.objectifProduction)-5}" text-anchor="end">Objectif ${etatInterface.objectifProduction.toLocaleString("fr-FR")}</text>` : "";
  const legend = equipes.map((e,i)=>`<span><i style="background:${["#2563eb","#f59e0b","#ff2c2c","#16a34a"][i]}"></i>Équipe ${e}</span>`).join("");
  return `<div class="graphique-ligne-avec-legende"><div class="conteneur-graphique-ligne"><svg class="graphique-ligne graphique-bandes" style="min-width:${largeur}px" viewBox="0 0 ${largeur} ${hauteur}" role="img" aria-label="Production par quart et par équipe">${grille}${objectif}${bandes}${courbe}<text class="date-graphique" transform="translate(16 ${(haut+bas)/2}) rotate(-90)" text-anchor="middle">Production (colis)</text><text class="date-graphique" x="${(gauche+droite)/2}" y="282" text-anchor="middle">Jour · Quart · Équipe</text></svg></div><div class="legende">${legend}<span class="legende-courbe"><i></i>Progression des barres</span></div></div>`;
}
function joursFiltresGraphique(reports) {
  if (etatInterface.debutPeriode || etatInterface.finPeriode) {
    const dates = reports.map((rapport) => rapport.date).filter(Boolean).sort();
    const debut = etatInterface.debutPeriode || dates[0], fin = etatInterface.finPeriode || dates.at(-1);
    if (debut && fin) return Math.floor((Date.parse(`${fin}T00:00:00`) - Date.parse(`${debut}T00:00:00`)) / 86400000) + 1;
  }
  if (etatInterface.jour) return 1;
  const [annee, mois] = etatInterface.mois.split("-").map(Number);
  return annee && mois ? new Date(annee, mois, 0).getDate() : 1;
}
function rapportModifiable(report) {
  if (!report || etatInterface.administrateur || report.equipe !== etatInterface.utilisateur || !report.createdAt)
    return false;
  const created = Date.parse(report.createdAt);
  return Number.isFinite(created) && Date.now() - created <= 8 * 60 * 60 * 1000;
}
function tableauRapports(rs, avecActions = false, actionsHistorique = false) {
  return `<div class="conteneur-tableau"><table><thead><tr><th>Date</th><th>Quart</th><th>Équipe</th><th>Effectif présent</th><th>Production</th><th>Tonnage (kg)</th>${avecActions ? "<th>Action</th>" : ""}</tr></thead><tbody>${rs
    .map((r) => {
      const d = reglesMetier.calculerIndicateurs(r);
      const action = actionsHistorique
        ? `<button class="secondaire" data-ouvrir="${echapperTexteHtml(r.id)}">Voir</button>${rapportModifiable(r) ? ` <button data-modifier="${echapperTexteHtml(r.id)}">Modifier</button>` : ""}`
        : `<button class="secondaire" data-ouvrir="${echapperTexteHtml(r.id)}">Voir</button> <button data-synthese="${echapperTexteHtml(r.id)}">Synthèse</button>`;
      return `<tr class="ligne-rapport" data-identifiant="${echapperTexteHtml(r.id)}"><td>${formaterDate(r.date)}</td><td>${echapperTexteHtml(r.quart)}</td><td>${echapperTexteHtml(r.equipe)}</td><td>${d.present}</td><td>${Number(r.production?.paniers || 0)}</td><td>${d.kg.toLocaleString("fr-FR")}</td>${avecActions ? `<td>${action}</td>` : ""}</tr>`;
    })
    .join("")}</tbody></table></div>`;
}
function lierBoutonsRapport(root = document) {
  root
    .querySelectorAll("[data-ouvrir]")
    .forEach((b) => (b.onclick = (event) => {
      event.stopPropagation();
      ouvrirRapport(b.dataset.ouvrir);
    }));
  root
    .querySelectorAll("[data-synthese]")
    .forEach((b) => (b.onclick = (event) => {
      event.stopPropagation();
      afficherSynthese(b.dataset.synthese);
    }));
  root
    .querySelectorAll("[data-modifier]")
    .forEach((b) => (b.onclick = (event) => {
      event.stopPropagation();
      const report = etatInterface.rapports.find((item) => item.id === b.dataset.modifier);
      if (!rapportModifiable(report)) {
        if (!report || report.equipe !== etatInterface.utilisateur) {
          afficherNotification("Vous ne pouvez consulter que les rapports de votre équipe.");
          return;
        }
      }
      creerRapport(report);
    }));
}
// afficherAccueil : construit les indicateurs, les six zones, le camembert et la courbe.
function afficherAccueil(el) {
  const rs = rapportsPeriode(),
    st = tousLesArrets(rs),
    arretsZone = st.filter((stop) => stop.impact !== "equipment"),
    prod = calculerSomme(rs.map((r) => r.production?.paniers)),
    tonnage = calculerSomme(rs.map((r) => r.production?.tonnageKg || (Number(r.production?.paniers || 0) * reglesMetier.KG_PAR_COLIS))),
    zones = reglesMetier.ZONES_ARRET.filter((zone) => zone !== "Séchage").map((zone) => ({
      name: zone,
      minutes: calculerSomme(arretsZone.filter((stop) => stop.zone === zone).map((stop) => stop.minutes)),
    })).concat([1, 2, 3].map((number) => ({
      name: `Séchoir ${number}`,
      minutes: calculerSomme(arretsZone.filter((stop) => stop.zone === "Séchage" && stop.equipment === `Séchoir ${number}`).map((stop) => stop.minutes)),
    }))),
    colors = ["#2563eb", "#f59e0b", "#FF2C2C", "#16a34a"],
    equipes = Object.keys(reglesMetier.EQUIPES),
    totals = equipes.map((equipe) =>
      calculerSomme(rs.filter((r) => r.equipe === equipe).map((r) => r.production?.paniers)),
    );
  const productionTotal = calculerSomme(totals);
  let angle = 0;
  const slices = totals
    .map((value, index) => {
      const start = angle;
      angle += productionTotal ? (value / productionTotal) * 360 : 0;
      return `${colors[index]} ${start}deg ${angle}deg`;
    })
    .join(",");
  angle = 0;
  // Place la lettre de chaque équipe et sa part sur le secteur correspondant.
  const pieLabels = productionTotal
    ? equipes
        .map((equipe, index) => {
          const sweep = (totals[index] / productionTotal) * 360;
          const middle = angle + sweep / 2;
          angle += sweep;

          const radians = (middle - 90) * (Math.PI / 180);
          const x = 50 + Math.cos(radians) * 28;
          const y = 50 + Math.sin(radians) * 28;
          const percent = ((totals[index] / productionTotal) * 100).toLocaleString(
            "fr-FR",
            { maximumFractionDigits: 1 },
          );

          return `<span class="etiquette-camembert" style="left:${x}%;top:${y}%">${equipe}<br>${percent} %</span>`;
        })
        .join("")
    : "";

  const chartMonths = new Set(rs.map((r) => String(r.date || "").slice(0, 7)).filter(Boolean));
  const chartMode = chartMonths.size > 1 ? "month" : "day";
  const comparerQuarts = joursFiltresGraphique(rs) <= 3;

  const creationRapport = !etatInterface.administrateur
    ? '<section class="panneau creation-accueil"><h2>Nouveau rapport de quart</h2><p class="discret">Créez le rapport de votre équipe. Retrouvez ensuite vos rapports dans « Historique et rapports ».</p><button id="demarrerRapport">Créer un nouveau rapport</button></section>'
    : "";
  el.innerHTML = `${creationRapport}<div class="cartes">
    <div class="carte">Rapports enregistrés<b>${rs.length}</b></div>
    <div class="carte">Production de la période<b>${prod.toLocaleString("fr-FR")} colis</b></div>
    <div class="carte">Tonnage réalisé<b>${tonnage.toLocaleString("fr-FR")} kg</b></div>
  </div>
  <div class="grille-deux resume-accueil">
    <section class="panneau zones-accueil">
      <h2>Temps d’arrêt par zone</h2>
      <div class="grille-zones">${zones.map(({ name, minutes }) =>
        `<article class="carte-zone"><span>${echapperTexteHtml(name)}</span><b>${reglesMetier.formaterDuree(minutes)}</b></article>`,
      ).join("")}</div>
    </section>
    <section class="panneau repartition-accueil">
      <h2>Répartition de la production par équipe</h2>
      <div class="disposition-camembert">
        <div class="camembert" style="background:conic-gradient(${slices || "#dbe5ef 0deg 360deg"})">${pieLabels}</div>
        <div>${equipes.map((equipe, index) => {
          const percent = productionTotal
            ? ((totals[index] / productionTotal) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })
            : "0";
          return `<div class="ligne-zone"><span><i class="point" style="background:${colors[index]}"></i>Équipe ${equipe} · ${percent} %</span><b>${totals[index].toLocaleString("fr-FR")} colis</b></div>`;
        }).join("")}</div>
      </div>
    </section>
  </div>
  <section class="panneau tendance-accueil">
    <div class="entete-tableau"><h2>${comparerQuarts ? "Production par Quart" : `Évolution de la production par équipe — ${chartMode === "month" ? "par mois" : "par jour"}`}</h2>${etatInterface.administrateur ? `<label class="objectif-production">Objectif (colis/quart)<input id="objectifProduction" type="number" min="0" step="1" value="${etatInterface.objectifProduction || ""}" placeholder="Saisir un objectif"></label>` : ""}</div>
    ${comparerQuarts ? graphiqueComparaisonQuarts(rs) : courbeProduction(rs, chartMode)}
  </section>`;
  const objectif = selectionner("#objectifProduction", el);
  if (objectif) objectif.onchange = () => { etatInterface.objectifProduction = Math.max(0, Number(objectif.value) || 0); localStorage.setItem("rapport-cq-production-objective", String(etatInterface.objectifProduction)); afficherEcran(); };
}
function afficherCreation(el) {
  el.innerHTML = `<section class="panneau"><h2>Nouveau rapport de quart</h2><p class="discret">Créez ou complétez le rapport de votre équipe. Les rapports enregistrés restent consultables dans l’historique.</p><button id="demarrerRapport">Créer un rapport</button></section>`;
  selectionner("#demarrerRapport").onclick = () => creerRapport();
}
function afficherRapports(el) {
  const rs = rapportsPeriode();
  const exportButton = etatInterface.administrateur ? '<div class="actions"><button id="exporterRapports" class="secondaire">Exporter Excel</button></div>' : "";
  el.innerHTML = `<section class="panneau"><h2>Rapports enregistrés</h2>${tableauRapports(rs, true)}${exportButton}<h3>Arrêts du rapport sélectionné</h3><div id="arretsRapport" class="discret">Sélectionnez un rapport dans le tableau.</div></section>`;
  lierBoutonsRapport();
  document.querySelectorAll("tbody tr[data-identifiant]").forEach((tr) => {
    tr.onclick = () => afficherArrets(tr.dataset.identifiant);
    tr.ondblclick = () => afficherArrets(tr.dataset.identifiant);
    tr.oncontextmenu = (e) => {
      e.preventDefault();
      afficherActionsContextuelles(tr.dataset.identifiant, e.clientX, e.clientY);
    };
  });
  if (etatInterface.administrateur) selectionner("#exporterRapports").onclick = () => exporterRapports(rs);
}
function afficherHistorique(el) {
  el.innerHTML = `<section class="panneau ${etatInterface.administrateur ? "" : "historique-chef-quart"}"><h2>Historique et rapports enregistrés</h2><div class="actions"><label>Date <input type="date" id="filtreDate"></label><label>Quart <select id="filtreQuart"><option value="">Tous</option>${reglesMetier.QUARTS.map((x) => `<option>${x}</option>`).join("")}</select></label><label>Équipe <select id="filtreEquipe"><option value="">Toutes</option>${Object.keys(
    reglesMetier.EQUIPES,
  )
    .map((x) => `<option value="${x}">${x}</option>`)
    .join(
    "",
    )}</select></label><button id="effacerFiltres" class="secondaire">Effacer les filtres</button>${etatInterface.administrateur ? '<button id="exporterHistorique">Exporter Excel</button>' : ""}</div><div id="tableauHistorique">${tableauRapports(rapportsPeriode(), !etatInterface.administrateur, !etatInterface.administrateur)}</div></section>`;
  const apply = () => {
    let list = rapportsPeriode();
    const date = selectionner("#filtreDate").value,
      quart = selectionner("#filtreQuart").value,
      equipe = selectionner("#filtreEquipe").value;
    list = list.filter(
      (r) =>
        (!date || r.date === date) &&
        (!quart || r.quart === quart) &&
        (!equipe || r.equipe === equipe),
    );
    selectionner("#tableauHistorique").innerHTML = tableauRapports(
      list,
      !etatInterface.administrateur,
      !etatInterface.administrateur,
    );
    document
      .querySelectorAll("#tableauHistorique tbody tr[data-identifiant]")
      .forEach((tr) => {
        tr.onclick = () => {};
        tr.ondblclick = () => afficherSynthese(tr.dataset.identifiant);
      });
    lierBoutonsRapport(selectionner("#tableauHistorique"));
    if (etatInterface.administrateur)
      selectionner("#exporterHistorique").onclick = () =>
        exporterRapports(list, selectionner("#filtreDate").value);
  };
  ["filtreDate", "filtreQuart", "filtreEquipe"].forEach(
    (id) => (selectionner("#" + id).onchange = apply),
  );
  selectionner("#effacerFiltres").onclick = () => {
    selectionner("#filtreDate").value = "";
    selectionner("#filtreQuart").value = "";
    selectionner("#filtreEquipe").value = "";
    apply();
  };
  apply();
}
function afficherActionsContextuelles(id, x, y) {
  document.querySelector(".menu-ligne")?.remove();
  const m = document.createElement("div");
  m.className = "menu-ligne";
  m.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:8;background:white;border:1px solid #cbd5e1;border-radius:8px;padding:6px;box-shadow:0 5px 20px #0003`;
  m.innerHTML =
    '<button class="secondaire" data-action="open">Voir le rapport de quart</button><button data-action="synth">Voir la synthèse de quart</button>';
  document.body.append(m);
  m.onclick = (e) => {
    const a = e.target.dataset.action;
    m.remove();
    if (a === "open") ouvrirRapport(id);
    if (a === "synth") afficherSynthese(id);
  };
  setTimeout(
    () => document.addEventListener("click", () => m.remove(), { once: true }),
    0,
  );
}
function afficherArrets(id, target = "arretsRapport") {
  const r = etatInterface.rapports.find((x) => x.id === id);
  if (!r) return;
  const stops = arretsDuRapport(r);
  etatInterface.identifiantRapportArretsSelectionne = id;
  etatInterface.cibleArretsSelectionnee = target;
  const box = selectionner(`#${target}`);
  if (!box) return;
  if (!stops.length) {
    box.innerHTML = "<p>Aucun arrêt enregistré pour ce rapport.</p>";
    return;
  }
  box.innerHTML = `<div class="conteneur-tableau">
      <table>
        <thead>
          <tr>
          <th> Type</th><th>Zone</th>
          <th>Équipement</th><th>Début</th>
          <th>Fin</th><th>Cause</th>
          <th>Durée</th>
          </tr>
        </thead>
            <tbody>${stops.map((s) =>
              `<tr>
              <td>${s.impact === "equipment" ? "Panne équipement, zone en marche" : "Arrêt de zone"} </td>
              <td>${echapperTexteHtml(s.zone)}</td>
              <td>${echapperTexteHtml(s.equipment || "—")}</td>
              <td>${echapperTexteHtml(reglesMetier.formaterHeure(s.start))}</td>
              <td>${echapperTexteHtml(reglesMetier.formaterHeure(s.end))}</td>
              <td>${echapperTexteHtml(s.cause)}</td><td>${reglesMetier.formaterDuree(s.minutes)}</td>
              </tr>`).join("")}
            </tbody>
      </table></div>`;
}
function afficherVueArrets(el) {
  const st = tousLesArrets().sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      reglesMetier.QUARTS.indexOf(a.quart) - reglesMetier.QUARTS.indexOf(b.quart) ||
      a.equipe.localeCompare(b.equipe) ||
      (reglesMetier.lireHeureEnMinutes(a.start) ?? 0) - (reglesMetier.lireHeureEnMinutes(b.start) ?? 0),
  );
  const zoneTotals = reglesMetier.ZONES_ARRET.filter((zone) => zone !== "Séchage").map((zone) => ({
    name: zone,
    minutes: calculerSomme(st.filter((stop) => stop.zone === zone && stop.impact !== "equipment").map((stop) => stop.minutes)),
  })).concat([1, 2, 3].map((number) => ({
    name: `Séchoir ${number}`,
    minutes: calculerSomme(st.filter((stop) => stop.zone === "Séchage" && stop.equipment === `Séchoir ${number}` && stop.impact !== "equipment").map((stop) => stop.minutes)),
  })));
  const equipmentTotals = Object.entries(st.reduce((totals, stop) => {
    if (stop.impact !== "equipment") return totals;
    const key = `${stop.zone} — ${stop.equipment || "Équipement non précisé"}`;
    totals[key] = (totals[key] || 0) + stop.minutes;
    return totals;
  }, {})).map(([name, minutes]) => ({ name, minutes }));
  const zoneCards = zoneTotals
    .map(
      ({ name, minutes }) =>
      `<article class="carte-zone"><span>${echapperTexteHtml(name)}</span>
      <b>${reglesMetier.formaterDuree(minutes)}</b></article>`,
    )
    .join("");
  const rows = st
    .map((s, i) => {
      const prev = st[i - 1],
        startGroup =
          !prev ||
          `${prev.date}|${prev.quart}|${prev.equipe}` !==
            `${s.date}|${s.quart}|${s.equipe}`;
      const zoneAffichee = /^Séchage$/i.test(s.zone) && /^Séchoir [123]$/i.test(s.equipment || "") ? s.equipment : s.zone;
      return `<tr class="${startGroup ? "debut-groupe-arrets" : ""}"><td>${formaterDate(s.date)}</td><td>${echapperTexteHtml(s.quart)}</td><td>${echapperTexteHtml(s.equipe)}</td><td>${echapperTexteHtml(s.impact === "equipment" ? "Panne équipement, zone en marche" : "Arrêt de zone")}</td><td>${echapperTexteHtml(zoneAffichee)}</td><td>${echapperTexteHtml(s.equipment || "—")}</td><td>${echapperTexteHtml(s.cause)}</td><td>${echapperTexteHtml(reglesMetier.formaterHeure(s.start))}–${echapperTexteHtml(reglesMetier.formaterHeure(s.end))}</td><td>${reglesMetier.formaterDuree(s.minutes)}</td></tr>`;
    })
    .join("");
  const equipmentCards = equipmentTotals.length
    ? equipmentTotals.map(({ name, minutes }) => `<article class="carte-zone"><span>${echapperTexteHtml(name)} · panne sans arrêt de zone</span><b>${reglesMetier.formaterDuree(minutes)}</b></article>`).join("")
    : '<p class="discret">Aucune panne d’équipement sans arrêt de zone pour cette période.</p>';
  el.innerHTML = `<section class="panneau resume-arrets"><div class="entete-tableau"><h2>Temps d’arrêt des zones et séchoirs</h2><button id="exporterArrets" class="secondaire">Exporter les arrêts XLSX</button></div><div class="grille-zones">${zoneCards}</div></section><section class="panneau resume-arrets"><h2>Pannes d’équipement — zone en marche</h2><div class="grille-zones">${equipmentCards}</div></section><section class="panneau details-arrets"><h2>Détail par jour et quart — un arrêt distinct par ligne</h2><div class="conteneur-tableau"><table><thead><tr><th>Jour</th><th>Quart</th><th>Équipe</th><th>Type</th><th>Zone</th><th>Équipement</th><th>Causes</th><th>Heures</th><th>Durée</th></tr></thead><tbody>${rows || '<tr><td colspan="9">Aucun arrêt enregistré pour cette période.</td></tr>'}</tbody></table></div></section>`;
  selectionner("#exporterArrets").onclick = async () => {
    const rows = [
      ["Jour", "Quart", "Équipe", "Type", "Zone", "Équipement", "Cause", "Heures", "Durée"],
      ...st.map((s) => [
        formaterDate(s.date),
        s.quart,
        s.equipe,
        s.impact === "equipment" ? "Panne équipement, zone en marche" : "Arrêt de zone",
        s.zone,
        s.equipment || "",
        s.cause,
        `${reglesMetier.formaterHeure(s.start)}–${reglesMetier.formaterHeure(s.end)}`,
        reglesMetier.formaterDuree(s.minutes),
      ]),
    ];
    if (
      await rapportQuart.exporterClasseurExcel({
        name: `temps-arret_${jetonFiltreDate()}.xlsx`,
        rows,
      })
    )
      afficherNotification("Export XLSX terminé");
  };
}
function creerRapport(rapportExistant = null) {
  const hits = {};
  etatInterface.rapports.forEach((r) =>
    arretsDuRapport(r).forEach((s) => {
      if (!s.cause) return;
      const k = s.zone || "Autre";
      hits[k] ||= {};
      hits[k][s.cause] = (hits[k][s.cause] || 0) + 1;
    }),
  );
  Object.entries(etatInterface.causesArret || {}).forEach(([zone, causes]) => {
    hits[zone] ||= {};
    (causes || []).forEach((cause) => { hits[zone][cause] = hits[zone][cause] || 0; });
  });
  window.suggestionsArret = Object.fromEntries(
    Object.entries(hits).map(([z, m]) => [
      z,
      Object.entries(m)
        .sort((a, b) => b[1] - a[1])
        .map(([cause]) => cause),
    ]),
  );
  FormulaireRapport.afficherFormulaire(rapportExistant, async (r) => {
    try {
      if (rapportExistant && !rapportModifiable(rapportExistant)) {
        afficherNotification("Le délai de modification de 8 heures est dépassé. Le rapport reste consultable.");
        return false;
      }
      const errors = reglesMetier.validerRapport(r);
      if (errors.length) throw new Error(errors.join("\n"));
      // Le même créneau ne peut appartenir qu’à une seule équipe.
      const reportId = `${r.date}_${r.quart}_${r.equipe}`;
      const duplicate = etatInterface.rapports.find(
        (saved) => saved.date === r.date && saved.quart === r.quart && saved.id !== reportId,
      );
      if (duplicate)
        throw new Error(
          `Un rapport existe déjà pour cette date et ce quart (équipe ${duplicate.equipe}).`,
        );
      await rapportQuart.enregistrerRapport(r);
      await rechargerDonnees();
      afficherEcran();
      afficherNotification("Rapport enregistré.");
      // Ouvre immédiatement la synthèse du rapport tout juste sauvegardé.
      const saved = etatInterface.rapports.find(
        (item) => item.date === r.date && item.quart === r.quart && item.equipe === r.equipe,
      );
      if (saved) {
        afficherSynthese(saved.id);
        try {
          const capturePath = await capturerTableauSynthese(saved);
          afficherEtatCapture(`Capture effectuée. Fichier enregistré ici : ${capturePath}`);
          afficherNotification(`Synthèse capturée : ${capturePath}`);
        } catch (captureError) {
          // Le rapport est déjà sauvegardé : une erreur de capture ne doit pas
          // laisser croire à l’opérateur que l’enregistrement a échoué.
          console.error("Capture automatique de la synthèse impossible :", captureError);
          afficherEtatCapture(`La capture n’a pas pu être effectuée : ${captureError.message}`);
          afficherNotification(`Rapport enregistré, capture impossible : ${captureError.message}`);
        }
      }
      return true;
    } catch (e) {
      alert(e.message);
      return false;
    }
  });
}
function ouvrirRapport(id) {
  const r = etatInterface.rapports.find((x) => x.id === id);
  if (!r) return;
  const d = reglesMetier.calculerIndicateurs(r),
    fmt = (k, v) =>
      `<div class="ligne-zone"><span>${echapperTexteHtml(k)}</span><b>${v == null || v === "" ? "—" : echapperTexteHtml(v)}</b></div>`,
    stops = arretsDuRapport(r),
    generators = Object.entries(r.generators || {}).map(([name, periods]) => {
      const detail = (periods || []).map((period) => `${reglesMetier.formaterHeure(period.start)}–${reglesMetier.formaterHeure(period.end)}`).join(", ") || "Aucune période";
      return fmt(name, `${detail} · Fonctionnement : ${reglesMetier.formaterDuree(d.generatorRunTotals[name] || 0)}`);
    }).join("");
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="fenetre-modale"><section class="panneau rapport-lecture-seule"><h2 class="titre-rapport"><span>Rapport de quart</span><button type="button" class="fermer-rapport" aria-label="Fermer" onclick="this.closest('.fenetre-modale').remove()">×</button></h2><p>${formaterDate(r.date)} · ${echapperTexteHtml(r.quart)} · Équipe ${echapperTexteHtml(r.equipe)} — ${echapperTexteHtml(reglesMetier.EQUIPES[r.equipe])}</p><h3>Effectif</h3>${fmt("Total", r.staff?.total)}${fmt("Présents", d.present)}${fmt("Absents", r.staff?.absent)}${fmt("Malades", r.staff?.malade)}${fmt("Permissions", r.staff?.permission)}${fmt("Congés", r.staff?.conge)}${fmt("Accidents", r.staff?.accidents)}<h3>Prélavage</h3>${fmt("Box 1", r.prelavage?.box)}${fmt("Godets", r.prelavage?.buckets)}${fmt("Total prélavé", `${reglesMetier.calculerIndicateurs(r).prelavageTotal.toLocaleString("fr-FR")} kg`)}${fmt("Box 2", r.prelavage?.secondBox)}${fmt("Godets box 2", r.prelavage?.secondBuckets)}<h3>Granulation</h3>${fmt("Box usinage", r.granulation?.box)}${fmt("Titre acide (g/l)", r.granulation?.acidTitre)}${fmt("Consommation acide (kg)", r.granulation?.acidConsumption)}${fmt("Paniers granulés", r.granulation?.baskets)}${fmt("Avance paniers", r.granulation?.basketAdvance)}${fmt("Paniers lavés", r.granulation?.basketsWashed)}<h3>Séchage et production</h3>${fmt("Paniers séchés", r.drying?.basketsDry)}${fmt("Production (colis)", r.production?.paniers)}${fmt("Tonnage (kg)", d.kg)}${fmt("Balles début / quart / traitées / fin", [r.production?.balesStart, r.production?.balesquart, r.production?.balesProcessed, r.production?.balesEnd].join(" / "))}${(r.drying?.sechoirs || []).map((x) => `<h4>Séchoir ${x.number}</h4>${fmt("Cycle / brûleurs 1–2", `${x.cycle} sec / ${x.bruleur1} / ${x.bruleur2}`)}${fmt("Compteur / gaz", `${x.counter || "—"} / ${x.gas1 || "—"} / ${x.gas2 || "—"}`)}`).join("")}<h3>Arrêts du quart</h3>${stops.length ? `<div class="conteneur-tableau"><table><thead><tr><th>Zone</th><th>Équipement</th><th>Début</th><th>Fin</th><th>Cause</th><th>Durée</th></tr></thead><tbody>${stops.map((s) => `<tr><td>${echapperTexteHtml(s.zone)}</td><td>${echapperTexteHtml(s.equipment || "—")}</td><td>${reglesMetier.formaterHeure(s.start)}</td><td>${reglesMetier.formaterHeure(s.end)}</td><td>${echapperTexteHtml(s.cause)}</td><td>${reglesMetier.formaterDuree(s.minutes)}</td></tr>`).join("")}</tbody></table></div>` : "<p>Aucun arrêt.</p>"}<h3>Groupes électrogènes</h3>${generators}<div class="actions"><button class="secondaire" onclick="this.closest('.fenetre-modale').remove()">Fermer</button></div></section></div>`,
  );
}
function construireBlocsSynthese(r) {
  const d = reglesMetier.calculerIndicateurs(r);
  const clock = (minutes) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min`;
  const row = (label, value, cls = "") => ({ label, value: value == null || value === "" ? "-" : value, cls });
  const champ = (value) => value == null || value === "" || Number(value) === 0 ? "-" : value;
  const stopsZone = (zone) => (r.stops || []).filter((s) => s.zone === zone);
  const stopRows = (stops) => (stops.length ? stops.map((s) => ({ label: "", value: `${s.impact === "equipment" ? "Panne équipement" : "Arrêt de zone"} · ${s.equipment || s.zone || ""} · ${reglesMetier.formaterHeure(s.start) || "-"}–${reglesMetier.formaterHeure(s.end) || "-"} · ${s.cause || "-"} · ${reglesMetier.formaterDuree(reglesMetier.dureeArret(s, r.quart))}`, cls: "detail-arret", colspan: 2 })) : [{ label: "", value: "Rien à Signaler", cls: "rien-signaler", colspan: 2 }]);
  const zoneRows = (label, zone) => {
    const stops = stopsZone(zone), down = stops.filter((s) => s.impact !== "equipment").reduce((n, s) => n + reglesMetier.dureeArret(s, r.quart), 0);
    return [row(`Tps d'arrêt ${label} (h:mm)`, clock(down), "cellule-arret"), row(`Tps de fonctionnement ${label} (h:mm)`, clock(Math.max(480 - down, 0)), "cellule-marche"), ...stopRows(stops)].map((item) => ({ ...item, group: zone }));
  };
  const left = [
    row("Nbre de Paniers", champ(r.drying?.basketsDry), "cellule-quantite"),
    row("Nbre de Colis", champ(r.production?.paniers), "cellule-quantite"),
    row("Qté production du quart (kg)", champ(d.kg).toLocaleString?.("fr-FR") || champ(d.kg), "cellule-quantite"),
    row("Poids moyen Paniers (kg)", d.averageBasket?.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), "cellule-moyenne"),
    row("Poids moyen Pains (kg)", d.averageBasketDiv28?.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), "cellule-moyenne"),
    ...zoneRows("Ligne n°1", "Ligne 1"), ...zoneRows("Ligne n°2", "Ligne 2"),
    row("Avances Paniers", r.granulation?.basketAdvance, "cellule-jaune"), row("Conso acide", r.granulation?.acidConsumption, "cellule-jaune"),
  ];
  const center = [];
  for (const dryer of d.sechoirs) {
    const stops = (r.drying?.sechoirs || []).find((s) => Number(s.number) === Number(dryer.number))?.stops || [];
    center.push(...[
      row(`Cycle du séchoir n°${dryer.number} (sec) / B1 / B2`, `${champ(dryer.cycle)} / ${champ(dryer.bruleur1)} / ${champ(dryer.bruleur2)}`, "cellule-verde"),
      row(`Tps d'arrêt séchoir n°${dryer.number} (h:mm)`, clock(dryer.stopMinutes), "cellule-arret"),
      row(`Tps de fonctionnement séchoir n°${dryer.number} (h:mm)`, clock(dryer.runMinutes), "cellule-marche"),
      row("Compteur séchoir / Gaz E1 / Gaz E2", `${champ(dryer.counter)} / ${champ(dryer.gas1)} / ${champ(dryer.gas2)}`, "cellule-verde"),
      ...stopRows(stops),
    ].map((item) => ({ ...item, group: `Séchoir ${dryer.number}` })));
  }
  center.push(row("Paniers lavés", r.granulation?.basketsWashed, "cellule-verde"));
  const prelavage = stopsZone("Prélavage"), prelavageDown = prelavage.reduce((n, s) => n + reglesMetier.dureeArret(s, r.quart), 0);
  const right = [row("Box prélavé", champ(r.prelavage?.box), "cellule-verde"), row("Nombre de Godets", champ(r.prelavage?.buckets), "cellule-verde"), row("Tps d'arrêt Prélavage (h:mm)", clock(prelavageDown), "cellule-arret"), row("Tps de fonctionnement Prélavage (h:mm)", clock(Math.max(480-prelavageDown,0)), "cellule-marche"), ...stopRows(prelavage)];
  for (const [name, periods] of Object.entries(r.generators || {})) {
    const minutes = (periods || []).reduce((n, x) => n + reglesMetier.dureeArret(x, r.quart), 0);
    right.push(row(`Tps de fonctionnement ${name} (h:mm)`, clock(minutes), "cellule-marche"));
  }
  right.push(row("Effectif total", champ(r.staff?.total), "cellule-verde"), row("Présents", champ(d.present), "cellule-verde"), row("Absent(s)", champ(r.staff?.absent), "cellule-verde"), row("Malade(s)", champ(r.staff?.malade), "cellule-verde"), row("Permissions(s)", champ(r.staff?.permission), "cellule-verde"), row("Congé(s)", champ(r.staff?.conge), "cellule-verde"), row("Balles détectées durant la quart", champ(r.production?.balesquart), "cellule-verde"), row("Balles détectées traitées", champ(r.production?.balesProcessed), "cellule-verde"));
  for (const zone of ["Conditionnement", "Autre"]) right.push(...zoneRows(zone, zone));
  const at = (items, index, item) => { items[index] = item; };
  const place = (items, start, entries, end) => {
    let index = start;
    for (const entry of entries) {
      if (index > end) break;
      items[index++] = entry;
    }
  };
  const l = Array(22), c = Array(22), rt = Array(22);
  place(l, 0, left.slice(0, 5), 4);
  place(l, 5, left.filter((x) => x.group === "Ligne 1").slice(0, 7), 11);
  place(l, 12, left.filter((x) => x.group === "Ligne 2").slice(0, 7), 19);
  at(l, 20, left.find((x) => x.label === "Avances Paniers"));
  at(l, 21, left.find((x) => x.label === "Conso acide"));
  for (let dryerIndex = 0; dryerIndex < 3; dryerIndex++) {
    const dryerRows = center.filter((x) => x.group === `Séchoir ${dryerIndex + 1}`);
    place(c, dryerIndex * 7, dryerRows.slice(0, 7), dryerIndex * 7 + 6);
  }
  at(c, 21, center.find((x) => x.label === "Paniers lavés"));
  place(rt, 0, right.slice(0, 4), 3);
  place(rt, 4, right.filter((x) => x.cls === "detail-arret" || x.cls === "rien-signaler").slice(0, 4), 7);
  place(rt, 8, right.filter((x) => x.label.startsWith("Tps de fonctionnement GE 2500")), 8);
  place(rt, 11, right.filter((x) => x.label.startsWith("Tps de fonctionnement GE 2000")), 11);
  const personnel = right.filter((x) => ["Effectif total", "Présents", "Absent(s)", "Malade(s)", "Permissions(s)", "Congé(s)", "Balles détectées durant la quart", "Balles détectées traitées"].includes(x.label));
  place(rt, 14, personnel, 21);
    return [l, c, rt];
}
// afficherSynthese : affiche le tableau paysage rempli depuis le rapport enregistré.
function afficherSynthese(id) {
  const r = etatInterface.rapports.find((x) => x.id === id);
  if (!r) return;
  const current = document.querySelector(".tiroir-synthese");
  if (current?.dataset.rapport === id) {
    current.closest(".fenetre-synthese")?.remove();
    return;
  }
  const blocks = construireBlocsSynthese(r);
  current?.closest(".fenetre-synthese")?.remove();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="fenetre-modale fenetre-synthese"><section class="tiroir-synthese panneau" data-rapport="${echapperTexteHtml(id)}">
      <div class="capture-synthese" id="captureSynthese">
        <div class="titre-synthese"><h2>SYNTHÈSE DE LA PRODUCTION DU QUART</h2><b>DATE: ${formaterDate(r.date)}</b><b>QUART: ${echapperTexteHtml(r.quart)}</b><b>ÉQUIPE: ${echapperTexteHtml(r.equipe)}</b></div>
        <div class="conteneur-tableau-synthese">${blocks.map((rows) => `<table class="tableau-synthese"><tbody>${rows.map((item) => item ? item.colspan ? `<tr><td colspan="2" class="${item.cls}">${echapperTexteHtml(item.value)}</td></tr>` : `<tr><td>${echapperTexteHtml(item.label)}</td><td class="${item.cls}">${echapperTexteHtml(item.value)}</td></tr>` : `<tr class="ligne-vide"><td colspan="2"></td></tr>`).join("")}</tbody></table>`).join("")}</div>
      </div>
      <div class="actions-synthese">
        <div class="boutons-synthese"><button id="capturerSynthese" class="secondaire">Capturer le tableau</button><button id="ouvrirCaptures" class="secondaire">Ouvrir le dossier de capture</button>
        <button type="button" class="secondaire fermer-synthese">Fermer</button>
        </div><p class="etat-synthese" id="etatCapture" role="status" aria-live="polite"></p>
      </div>
    </section></div>`,
  );
  selectionner(".fermer-synthese").onclick = () =>
    document.querySelector(".fenetre-synthese")?.remove();
  selectionner("#capturerSynthese").onclick = async () => {
    try {
      const file = await capturerTableauSynthese(r);
      afficherEtatCapture(`Capture effectuée. Fichier enregistré ici : ${file}`);
      afficherNotification("Capture de la synthèse enregistrée.");
    } catch (e) {
      afficherEtatCapture(`La capture n’a pas pu être effectuée : ${e.message}`);
    }
  };
  selectionner("#ouvrirCaptures").onclick = async () => {
    const error = await rapportQuart.ouvrirDossierCaptures();
    if (error) afficherEtatCapture(`Ouverture du dossier impossible : ${error}`);
  };
}
function afficherEtatCapture(message) {
  const status = document.querySelector("#etatCapture");
  if (status) status.textContent = message;
}
// Capture le tableau entier, en levant temporairement le défilement interne.
async function capturerTableauSynthese(report) {
  const node = document.querySelector("#captureSynthese");
  if (!node) throw new Error("La synthèse n’est pas affichée.");
  const modal = node.closest(".fenetre-synthese");
  const drawer = node.closest(".tiroir-synthese");
  const wrap = node.querySelector(".conteneur-tableau-synthese");
  const tables = [...node.querySelectorAll(".tableau-synthese")];
  const table = tables[0];
  const cells = node.querySelectorAll(".tableau-synthese th, .tableau-synthese td");
  const savedStyles = [modal, drawer, node, wrap, ...tables].map((element) => element.style.cssText);
  const savedCellStyles = [...cells].map((cell) => cell.style.cssText);
  try {
    drawer.style.height = "auto";
    drawer.style.maxHeight = "none";
    drawer.style.overflow = "visible";
    node.style.flex = "none";
    node.style.minHeight = "auto";
    wrap.style.height = "auto";
    wrap.style.maxHeight = "none";
    wrap.style.flex = "none";
    wrap.style.overflow = "visible";
    tables.forEach((item) => { item.style.height = "auto"; });
    // Deux frames laissent Chromium recalculer la taille réelle du tableau.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const bounds = node.getBoundingClientRect();
    const safeName = String(report.quart || "Quart").replace(/[^\w-]+/g, "-");
    return await rapportQuart.capturerSynthese({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      reportId: report.id,
      name: `Synthese_${report.date}_${safeName}.png`,
    });
  } finally {
    [modal, drawer, node, wrap, ...tables].forEach((element, index) => {
      element.style.cssText = savedStyles[index];
    });
    [...cells].forEach((cell, index) => {
      cell.style.cssText = savedCellStyles[index];
    });
  }
}
// exporterRapports : exporte les rapports visibles en reprenant la date du filtre.
async function exporterRapports(rs, datePrecise = "") {
  const rows = [
    [
      "Date",
      "Quart",
      "Équipe",
      "Effectif présent",
      "Production",
      "Tonnage (kg)",
    ],
    ...rs.map((r) => {
      const d = reglesMetier.calculerIndicateurs(r);
      return [
        formaterDate(r.date),
        r.quart,
        r.equipe,
        d.present,
        r.production?.paniers,
        d.kg,
      ];
    }),
  ];
  if (
    await rapportQuart.exporterClasseurExcel({
      name: `rapports-quart_${jetonFiltreDate(datePrecise)}.xlsx`,
      rows,
    })
  )
    afficherNotification("Export Excel terminé");
}
async function initialiserApplication() {
  await rechargerDonnees();
  if (etatInterface.cleRecuperation) {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div class="fenetre-modale fenetre-recuperation"><section class="panneau"><h2>Notez la clé de récupération</h2><p>Elle permet d'initialiser l'administrateur, de réinitialiser un mot de passe d'équipe et de déplacer une sauvegarde. Conservez-la en lieu sûr.</p><p class="code-recuperation">${echapperTexteHtml(etatInterface.cleRecuperation)}</p><button id="copierCleRecuperation" class="secondaire">Copier la clé</button><label class="champ confirmation-recuperation"><input type="checkbox" id="cleRecuperationEnregistree"> J'ai noté cette clé et je la range en lieu sûr</label><button id="confirmerRecuperation" disabled>Continuer</button></section></div>`,
    );
    selectionner("#copierCleRecuperation").onclick = async () => {
      try {
        await navigator.clipboard.writeText(etatInterface.cleRecuperation);
        afficherNotification("Clé copiée.");
      } catch {
        afficherNotification("Copie indisponible : notez la clé affichée.");
      }
    };
    selectionner("#cleRecuperationEnregistree").onchange = (e) =>
      (selectionner("#confirmerRecuperation").disabled = !e.target.checked);
    selectionner("#confirmerRecuperation").onclick = async () => {
      await rapportQuart.confirmerCleRecuperation();
      document.querySelector(".fenetre-recuperation").remove();
      etatInterface.cleRecuperation = null;
      afficherConnexion();
    };
  }
}
initialiserApplication()
  .then(afficherConnexion)
  .catch((e) => {
    racineInterface.textContent = "Erreur de démarrage : " + e.message;
  });
