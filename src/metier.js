// Modèle métier JavaScript porté de Donnees.cs / FormPrincipal.cs.
// Les fonctions ci-dessous traduisent les calculs de production en règles réutilisables.
"use strict";

const EQUIPES = Object.freeze({
  A: "KONAN LUC",
  B: "EYO NESTOR",
  C: "DAMEY JEAN-BAPTISTE",
  D: "TIA LOU EDWIGE",
});
const QUARTS = Object.freeze(["07h-15h", "15h-23h", "23h-07h"]);
const ZONES_ARRET = Object.freeze([
  "Prélavage",
  "Conditionnement",
  "Ligne 1",
  "Ligne 2",
  "Séchage",
  "Autre",
]);
const KG_PAR_COLIS = 1260;
const KG_PAR_GODET = 1500;
const MINUTES_PAR_QUART = 480;

function creerRapportVide() {
  return {
    date: new Date().toISOString().slice(0, 10),
    quart: QUARTS[2],
    equipe: "A",
    staff: {
      total: 0,
      absent: 0,
      malade: 0,
      permission: 0,
      conge: 0,
      accidents: 0,
    },
    prelavage: { box: "", buckets: 0, secondBox: "", secondBuckets: 0 },
    granulation: {
      box: "",
      acidTitre: 1,
      acidConsumption: 1,
      baskets: 0,
      basketAdvance: "",
      basketsWashed: "",
    },
    drying: {
      basketsDry: 0,
      sechoirs: [1, 2, 3].map((number) => ({
        number,
        cycle: 0,
        bruleur1: 0,
        bruleur2: 0,
        counter: "",
        gas1: "",
        gas2: "",
        stops: [],
      })),
    },
    production: {
      paniers: 0,
      tonnageKg: 0,
      balesStart: 0,
      balesquart: 0,
      balesProcessed: 0,
      balesEnd: 0,
    },
    generators: { "GE 2500 KVA": [], "GE 2000 KVA": [] },
    stops: [],
  };
}
// lireHeureEnMinutes : convertit une saisie comme « 07H30 » en minutes après minuit.
function lireHeureEnMinutes(value) {
  const m = String(value ?? "")
    .trim()
    .match(/^(\d{1,2})\s*[:hH.]\s*(\d{0,2})$/);
  if (!m) return null;
  const h = Number(m[1]),
    minute = Number(m[2] || 0);
  return h <= 23 && minute <= 59 ? h * 60 + minute : null;
}
function formaterHeure(value) {
  const n = lireHeureEnMinutes(value);
  if (n === null) return "";
  return `${String(Math.floor(n / 60)).padStart(2, "0")}H${String(n % 60).padStart(2, "0")}`;
}
function intervalleDansQuart(startValue, endValue, quart) {
  const start = lireHeureEnMinutes(startValue), end = lireHeureEnMinutes(endValue);
  const debutQuart = { [QUARTS[0]]: 7 * 60, [QUARTS[1]]: 15 * 60, [QUARTS[2]]: 23 * 60 }[quart];
  if (start === null || end === null || debutQuart === undefined) return false;
  const debut = (start - debutQuart + 1440) % 1440;
  let fin = (end - debutQuart + 1440) % 1440;
  if (fin <= debut) fin += 1440;
  return debut < MINUTES_PAR_QUART && fin <= MINUTES_PAR_QUART && fin > debut;
}
// intervalleArretValide : autorise le passage à minuit uniquement au quart de nuit.
function intervalleArretValide(startValue, endValue, quart) {
  const start = lireHeureEnMinutes(startValue),
    end = lireHeureEnMinutes(endValue);
  if (start === null || end === null || start === end) return false;
  if (end < start && quart !== QUARTS[2]) return false;
  return intervalleDansQuart(startValue, endValue, quart) &&
    (end - start + 1440) % 1440 <= MINUTES_PAR_QUART;
}
// dureeArret : calcule la durée et prend en charge le passage à minuit du quart de nuit.
function dureeArret(stop, quart) {
  const start = lireHeureEnMinutes(stop.start),
    end = lireHeureEnMinutes(stop.end);
  if (!intervalleArretValide(stop.start, stop.end, quart)) return 0;
  return (end - start + 1440) % 1440;
}
function estPanneEquipementSeule(stop) {
  return stop?.impact === "equipment";
}
function formaterDuree(minutes) {
  const n = Math.max(0, Math.trunc(Number(minutes) || 0));
  return `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, "0")} min`;
}
function effectifPresent(r) {
  const s = r.staff || {};
  return (
    Number(s.total || 0) -
    ["absent", "malade", "permission", "conge"].reduce(
      (n, k) => n + Number(s[k] || 0),
      0,
    )
  );
}
function calculerIndicateurs(r) {
  const paniers = Number(r.production?.paniers || 0),
    dry = Number(r.drying?.basketsDry || 0);
  const stops = r.stops || [];
  const stopTotals = {};
  const equipmentStopTotals = {};
  const ajouterArret = (stop, zone) => {
    const minutes = dureeArret(stop, r.quart);
    if (estPanneEquipementSeule(stop)) {
      const equipment = String(stop.equipment || "Équipement non précisé").trim();
      const key = `${zone} — ${equipment}`;
      equipmentStopTotals[key] = (equipmentStopTotals[key] || 0) + minutes;
    } else {
      stopTotals[zone] = (stopTotals[zone] || 0) + minutes;
    }
  };
  const generatorRunTotals = {};
  Object.entries(r.generators || {}).forEach(([name, periods]) => {
    generatorRunTotals[name] = (periods || []).reduce(
      (n, x) => n + dureeArret(x, r.quart),
      0,
    );
  });
  stops.forEach((s) => {
    const zone = s.zone || "Autre";
    ajouterArret(s, zone);
  });
  (r.drying?.sechoirs || []).forEach((d) => {
    (d.stops || []).forEach((stop) =>
      ajouterArret({ ...stop, equipment: stop.equipment || `Séchoir ${d.number}` }, "Séchage"),
    );
  });
  const kg = paniers * KG_PAR_COLIS;
  return {
    present: effectifPresent(r),
    kg,
    prelavageTotal:
      (Number(r.prelavage?.buckets || 0) +
        Number(r.prelavage?.secondBuckets || 0)) *
      KG_PAR_GODET,
    averageBasket: dry ? ((paniers * 36) / dry) * 35 : null,
    averageBasketDiv28: dry ? (((paniers * 36) / dry) * 35) / 28 : null,
    stopTotals,
    equipmentStopTotals,
    totalEquipmentStops: Object.values(equipmentStopTotals).reduce((a, b) => a + b, 0),
    generatorRunTotals,
    totalStops: Object.values(stopTotals).reduce((a, b) => a + b, 0),
    sechoirs: (r.drying?.sechoirs || []).map((d) => {
      const total = (d.stops || [])
        .filter((s) => !estPanneEquipementSeule(s))
        .reduce((a, s) => a + dureeArret(s, r.quart), 0);
      return {
        ...d,
        stopMinutes: total,
        runMinutes: Math.max(MINUTES_PAR_QUART - total, 0),
      };
    }),
  };
}
// validerRapport : contrôle les champs et l’ordre des heures avant l’enregistrement.
function validerRapport(r) {
  const errors = [];
  if (!r.date) errors.push("La date est obligatoire.");
  if (!QUARTS.includes(r.quart)) errors.push("Sélectionnez un quart valide.");
  if (!EQUIPES[r.equipe]) errors.push("Sélectionnez une équipe valide.");
  if (effectifPresent(r) < 0)
    errors.push("Les absences dépassent l’effectif total.");
  if (Number(r.production?.paniers || 0) < 0)
    errors.push("La production ne peut pas être négative.");
  for (const sechoir of r.drying?.sechoirs || []) {
    for (const [label, value] of [["Brûleur 1", sechoir.bruleur1], ["Brûleur 2", sechoir.bruleur2]]) {
      if (Number(value) < 0 || Number(value) > 130)
        errors.push(`${label} du séchoir ${sechoir.number} doit être compris entre 0 et 130.`);
    }
  }
  const checkTimeRange = (startValue, endValue, label) => {
    if (!startValue && !endValue) return;
    const start = lireHeureEnMinutes(startValue),
      end = lireHeureEnMinutes(endValue);
    if (start === null || end === null) {
      errors.push(`Heure invalide pour ${label}. Saisissez une heure comme 07H30.`);
    } else if (start === end || (end < start && r.quart !== QUARTS[2])) {
      errors.push(`La fin de ${label} doit suivre le début. Seul le quart 23h-07h peut passer minuit.`);
    } else if (!intervalleDansQuart(startValue, endValue, r.quart)) {
      errors.push(`Les heures de ${label} doivent être comprises dans le quart ${r.quart}.`);
    } else if (!intervalleArretValide(startValue, endValue, r.quart)) {
      errors.push(`La durée de ${label} ne peut pas dépasser 8 heures.`);
    }
  };
  for (const stop of [
    ...(r.stops || []),
    ...(r.drying?.sechoirs || []).flatMap((d) => d.stops || []),
  ]) {
    if (estPanneEquipementSeule(stop) && !String(stop.equipment || "").trim())
      errors.push(`Précisez l’équipement en panne dans ${stop.zone || "la zone concernée"}.`);
    if (estPanneEquipementSeule(stop) && (!stop.start || !stop.end))
      errors.push(`Saisissez le début et la fin de la panne de l’équipement dans ${stop.zone || "la zone concernée"}.`);
    checkTimeRange(stop.start, stop.end, `l’arrêt ${stop.zone || ""}`);
  }
  Object.entries(r.generators || {}).forEach(([name, periods]) =>
    (periods || []).forEach((period) =>
      checkTimeRange(period.start, period.end, `la période du ${name}`),
    ),
  );
  return errors;
}
function lignesSynthese(r) {
  const d = calculerIndicateurs(r),
    sechoirs = d.sechoirs;
  const asClock = (minutes) => {
    const total = Math.max(0, Math.trunc(Number(minutes) || 0));
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}:00`;
  };
  const decimal2 = (value) =>
    value == null
      ? "-"
      : Number(value).toLocaleString("fr-FR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
  const decimal1 = (value) =>
    Number(value || 0).toLocaleString("fr-FR", {
      maximumFractionDigits: 1,
    });

  const rows = [];
  const section = (label) => rows.push({ kind: "section", label });
  const value = (label, v, cls = "") => rows.push({ label, value: v, valueClass: cls });
  const allStops = [
    ...(r.stops || []),
    ...(r.drying?.sechoirs || []).flatMap((dryer) =>
      (dryer.stops || []).map((stop) => ({ ...stop, zone: "Séchage", equipment: stop.equipment || `Séchoir ${dryer.number}` }))),
  ];
  const stopLine = (stop) => `${stop.equipment ? `${stop.equipment} · ` : ""}${stop.start || "—"}–${stop.end || "—"} · ${stop.cause || "Cause non précisée"} · ${formaterDuree(dureeArret(stop, r.quart))}`;
  const zoneSection = (label, zone, runMinutes = null, stops = null) => {
    section(label);
    const zoneStops = stops || allStops.filter((stop) => stop.zone === zone && !estPanneEquipementSeule(stop));
    const stopped = zoneStops.reduce((sum, stop) => sum + dureeArret(stop, r.quart), 0);
    rows.push({ label: `Tps d'arrêt ${label} (h:mm)`, value: asClock(stopped), valueClass: "cellule-arret" });
    if (runMinutes !== null) rows.push({ label: `Tps de fonctionnement ${label} (h:mm)`, value: asClock(runMinutes), valueClass: "cellule-marche" });
    if (zoneStops.length) zoneStops.forEach((stop) => value("Arrêt enregistré", stopLine(stop)));
    else value("Arrêts", "Rien à Signaler");
  };

  section("Production du quart");
  value("Nbre de Paniers", Number(r.drying?.basketsDry || 0), "cellule-quantite");
  value("Nbre de Colis", Number(r.production?.paniers || 0), "cellule-quantite");
  value("Qté production du quart (kg)", d.kg.toLocaleString("fr-FR"), "cellule-quantite");
  value("Poids moyen Paniers (kg)", decimal2(d.averageBasket), "cellule-moyenne");
  value("Poids moyen Pains (kg)", decimal2(d.averageBasketDiv28), "cellule-moyenne");

  zoneSection("Ligne n°1", "Ligne 1", Math.max(MINUTES_PAR_QUART - (d.stopTotals["Ligne 1"] || 0), 0));
  zoneSection("Ligne n°2", "Ligne 2", Math.max(MINUTES_PAR_QUART - (d.stopTotals["Ligne 2"] || 0), 0));
  sechoirs.forEach((dryer) => {
    const dryerStops = (r.drying?.sechoirs || []).find((x) => Number(x.number) === Number(dryer.number))?.stops || [];
    section(`Séchoir n°${dryer.number}`);
    value(`Cycle séchoir n°${dryer.number} (sec) / B1 / B2`, `${dryer.cycle || 0} / ${dryer.bruleur1 || 0} / ${dryer.bruleur2 || 0}`, "cellule-verde");
    rows.push({ label: `Tps d'arrêt séchoir n°${dryer.number} (h:mm)`, value: asClock(dryer.stopMinutes), valueClass: "cellule-arret" });
    rows.push({ label: `Tps de fonctionnement séchoir n°${dryer.number} (h:mm)`, value: asClock(dryer.runMinutes), valueClass: "cellule-marche" });
    value("Compteur séchoir / Gaz E1 / Gaz E2", `${dryer.counter || "—"} / ${dryer.gas1 || "—"} / ${dryer.gas2 || "—"}`, "cellule-verde");
    if (dryerStops.length) dryerStops.forEach((stop) => value("Arrêt enregistré", stopLine({ ...stop, equipment: stop.equipment || `Séchoir ${dryer.number}` })));
    else value("Arrêts", "Rien à Signaler");
  });
  zoneSection("Prélavage", "Prélavage", Math.max(MINUTES_PAR_QUART - (d.stopTotals.Prélavage || 0), 0));
  zoneSection("Conditionnement", "Conditionnement", Math.max(MINUTES_PAR_QUART - (d.stopTotals.Conditionnement || 0), 0));
  zoneSection("Autres arrêts", "Autre", Math.max(MINUTES_PAR_QUART - (d.stopTotals.Autre || 0), 0));

  section("Générateurs et effectif");
  for (const name of ["GE 2500 KVA", "GE 2000 KVA"]) {
    const total = d.generatorRunTotals[name] || 0;
    value(`Tps de fonctionnement ${name} (h:mm)`, asClock(total), "cellule-marche");
  }
  value("Box prélavé", r.prelavage?.box || "—", "cellule-verde");
  value("Nombre de Godets", Number(r.prelavage?.buckets || 0), "cellule-verde");
  value("Effectif total", Number(r.staff?.total || 0), "cellule-verde");
  value("Présents", d.present, "cellule-verde");
  value("Absent(s)", Number(r.staff?.absent || 0), "cellule-verde");
  value("Malade(s)", Number(r.staff?.malade || 0), "cellule-verde");
  value("Permissions(s)", Number(r.staff?.permission || 0), "cellule-verde");
  value("Congé(s)", Number(r.staff?.conge || 0), "cellule-verde");
  value("Balles détectées durant le quart", Number(r.production?.balesquart || 0), "cellule-verde");
  value("Balles détectées traitées", Number(r.production?.balesProcessed || 0), "cellule-verde");
  value("Avances Paniers", r.granulation?.basketAdvance || "—", "cellule-jaune");
  value("Conso acide", decimal1(r.granulation?.acidConsumption), "cellule-jaune");
  value("Paniers lavés", r.granulation?.basketsWashed || "—", "cellule-verde");
  return rows;
}
function texteRapport(r) {
  const d = calculerIndicateurs(r);
  const display = (value) => (String(value ?? "").trim() ? value : "-");
  const hms = (minutes) => formaterDuree(minutes);
  const lines = [
    `RAPPORT CHEF DE QUART ||${r.date} || Quart ${r.quart} || }`,
    `${EQUIPES[r.equipe]} || Équipe ${r.equipe}`,
    "====================",
    `EFFECTIF : ${r.staff?.total || 0} | Présent ${d.present} | Absent ${r.staff?.absent || 0} | Malade ${r.staff?.malade || 0} | Permission ${r.staff?.permission || 0} | congé : ${r.staff?.conge || 0}`,
    `ACCIDENT DE TRAVAIL : ${r.staff?.accidents || 0}`,
    "====================",
    `Paniers séchés : ${r.drying?.basketsDry || 0} | Production ${r.production?.paniers || 0} colis, soit ${d.kg.toLocaleString("fr-FR")} kg`,
    `Poids moyen d'un panier : ${d.averageBasket == null ? "-" : d.averageBasket.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Poids moyen d'un pain : ${d.averageBasketDiv28 == null ? "-" : d.averageBasketDiv28.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `Box en cours d'usinage : ${display(r.granulation?.box)}`,
    `Paniers granulés : ${r.granulation?.baskets || 0} | Titre d'acide : ${r.granulation?.acidTitre ?? 0} g/l | Conso acide : ${r.granulation?.acidConsumption || 0} kg`,
    `Box prélavé : (${display(r.prelavage?.box)}) | ${r.prelavage?.buckets || 0} godets | total prélavé ${((Number(r.prelavage?.buckets) || 0) * KG_PAR_GODET).toLocaleString("fr-FR")} kg`,
  ];
  if (Number(r.prelavage?.secondBuckets) > 0 || String(r.prelavage?.secondBox || "").trim())
    lines.push(`Deuxième box prélavé : (${display(r.prelavage?.secondBox)}) | ${r.prelavage?.secondBuckets || 0} godets | total prélavé ${((Number(r.prelavage?.secondBuckets) || 0) * KG_PAR_GODET).toLocaleString("fr-FR")} kg`);

  for (const zone of ["Ligne 1", "Ligne 2"]) {
    const minutes = d.stopTotals[zone] || 0;
    lines.push(`${zone} : arrêts ${hms(minutes)} | fonctionnement ${hms(Math.max(MINUTES_PAR_QUART - minutes, 0))}`);
  }
  lines.push(`Avance panier fin : ${display(r.granulation?.basketAdvance)}`);
  lines.push("====================",);

  for (const sechoir of d.sechoirs) {
    lines.push(`Séchoir ${sechoir.number} : cycle ${sechoir.cycle || 0} sec | brûleurs ${sechoir.bruleur1 || 0}/${sechoir.bruleur2 || 0} | arrêt ${hms(sechoir.stopMinutes)} | marche ${hms(sechoir.runMinutes)}`);
  }

  lines.push("====================",);
  lines.push(`Balles détectées : début ${r.production?.balesStart || 0} | Pendant le quart ${r.production?.balesquart || 0} | Balles traitées ${r.production?.balesProcessed || 0} | Fin de quart ${r.production?.balesEnd || 0}`);
  lines.push(`Paniers lavés : ${display(r.granulation?.basketsWashed)}`);
  lines.push("====================",);
  lines.push("LES ARRÊTS DU QUART");

  const stops = [
    ...(r.stops || []),
    ...(r.drying?.sechoirs || []).flatMap((sechoir) =>
      (sechoir.stops || []).map((stop) => ({
        ...stop,
        zone: "Séchage",
        equipment: stop.equipment || `Séchoir ${sechoir.number}`,
      })),
    ),
  ];
  const equipmentFailures = stops.filter(estPanneEquipementSeule);
  const zoneStops = stops.filter((stop) => !estPanneEquipementSeule(stop));
  lines.push("PANNES D’ÉQUIPEMENT (zone en fonctionnement)");
  if (equipmentFailures.length) {
    for (const stop of equipmentFailures) {
      const cause = stop.cause || "cause non précisée";
      lines.push(`- ${stop.zone} — ${stop.equipment} | ${stop.start} - ${stop.end} : ${cause} | ${hms(dureeArret(stop, r.quart))}`);
    }
  } else {
    lines.push("Aucune");
  }
  lines.push("ARRÊTS DE ZONE");
  if (zoneStops.length) {
    for (const stop of zoneStops) {
      const cause = stop.cause || "cause non précisée";
      const zone = stop.equipment ? `${stop.zone} (${stop.equipment})` : stop.zone;
      lines.push(`- ${zone} | ${stop.start} - ${stop.end} : ${cause} | ${hms(dureeArret(stop, r.quart))}`);
    }
  } else {
    lines.push("Aucun");
  }

  lines.push("====================",);
  lines.push("GÉNÉRATEURS (Fonctionnement)");
  for (const [name, periods] of Object.entries(r.generators || {})) {
    const total = d.generatorRunTotals[name] || 0;
    const detail = periods?.length
      ? ` (démarrage-arrêt : ${periods.map((period) => `${period.start}-${period.end}`).join(", ")})`
      : "";
    lines.push(`${name} : ${hms(total)}${detail}`);
  }
  return lines.join("\n");
}
function identifiantRapport(r) {
  return `${r.date}_${r.quart}_${r.equipe}`;
}
window.ReglesMetier = Object.freeze({
  EQUIPES,
  QUARTS,
  ZONES_ARRET,
  KG_PAR_COLIS,
  KG_PAR_GODET,
  MINUTES_PAR_QUART,
  creerRapportVide,
  lireHeureEnMinutes,
  formaterHeure,
  intervalleArretValide,
  intervalleDansQuart,
  dureeArret,
  formaterDuree,
  effectifPresent,
  calculerIndicateurs,
  validerRapport,
  lignesSynthese,
  texteRapport,
  identifiantRapport,
});
