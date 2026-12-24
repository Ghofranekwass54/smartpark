/* =====================================================
   SmartPark : version complète (données simulées)
   ===================================================== */
var MDP = "smartpark2026";
var CLE = "smartpark_v2";

// Position par défaut (Sfax) si le GPS est refusé
var pos = { lat: 34.7406, lon: 10.7603 };
var gpsMsg = "Position par défaut : Sfax";

// 0 = libre, 1 = occupée, 2 = réservée
var parkings = [
  { nom: "Parking Centre-Ville", lat: 34.7390, lon: 10.7600, tarif: 1.5, horaires: "24h/24",
    offre: "Abonnement mensuel : 25 DT", places: [0, 0, 0, 0, 0, 0] },
  { nom: "Parking Gare", lat: 34.7298, lon: 10.7614, tarif: 1.0, horaires: "06h-22h",
    offre: "Parking surveillé", places: [0, 0, 0, 0, 0, 0] },
  { nom: "Parking du Port", lat: 34.7340, lon: 10.7780, tarif: 0.8, horaires: "24h/24",
    offre: "Ouvert aux motos", places: [0, 0, 0, 0, 0, 0] }
];

var vue = "home";      // home, detail, resa, hist, facture
var ouvert = false;    // true après la connexion
var cur = 0;           // parking ouvert
var choix = null;      // place choisie
var jour = "", arr = "", sor = "";
var info = "", err = "";
var res = null;        // réservation en cours (ou null)
var hist = [];         // historique des factures

/* ---------- Outils ---------- */
function $(id) { return document.getElementById(id); }
function deux(n) { return (n < 10 ? "0" : "") + n; }
function dateLocale(d) { return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()); }
function heureLocale(d) { return deux(d.getHours()) + ":" + deux(d.getMinutes()); }
function formatDate(j) { return j.split("-").reverse().join("/"); }
function code() { return Math.random().toString(36).slice(2, 8).toUpperCase(); }
function duree(m) { return Math.floor(m / 60) + " h " + deux(Math.round(m % 60)) + " min"; }

function dureeEntre(a, s) {
  if (!a || !s) return 0;
  var x = a.split(":"), y = s.split(":");
  var d = (Number(y[0]) * 60 + Number(y[1])) - (Number(x[0]) * 60 + Number(x[1]));
  return d < 0 ? d + 24 * 60 : d;   // sortie le lendemain
}

function libres(p) {
  var n = 0;
  for (var i = 0; i < p.places.length; i++) if (p.places[i] === 0) n++;
  return n;
}
function plusProche(p) {            // première place libre = la plus proche de l'entrée
  for (var i = 0; i < p.places.length; i++) if (p.places[i] === 0) return i;
  return -1;
}

/* ---------- GPS : distance et temps de trajet ---------- */
function distance(p) {
  var R = 6371, r = Math.PI / 180;
  var dLat = (p.lat - pos.lat) * r, dLon = (p.lon - pos.lon) * r;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(pos.lat * r) * Math.cos(p.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function trajet(p) { return Math.max(1, Math.round(distance(p) / 25 * 60)); } // 25 km/h en ville

function gps() {
  if (!navigator.geolocation) { gpsMsg = "GPS indisponible : position par défaut (Sfax)"; render(); return; }
  gpsMsg = "Recherche de ta position…"; render();
  navigator.geolocation.getCurrentPosition(function (p) {
    pos = { lat: p.coords.latitude, lon: p.coords.longitude };
    gpsMsg = "Ta position a été détectée"; render();
  }, function () {
    gpsMsg = "GPS refusé : position par défaut (Sfax)"; render();
  });
}

/* ---------- Sauvegarde (reste après un refresh) ---------- */
function sauver() {
  try { localStorage.setItem(CLE, JSON.stringify({ res: res, hist: hist })); } catch (e) {}
}
function charger() {
  try {
    var d = JSON.parse(localStorage.getItem(CLE) || "{}");
    res = d.res || null; hist = d.hist || [];
  } catch (e) { res = null; hist = []; }
  expiree();
  if (res) parkings[res.parking].places[res.place] = res.etat === "en_cours" ? 1 : 2;
}

// Réservation annulée si le conducteur a plus de 15 min de retard
function expiree() {
  if (!res || res.etat !== "reservee") return false;
  var limite = new Date(res.jour + "T" + res.arr).getTime() + 15 * 60000;
  if (Date.now() <= limite) return false;
  parkings[res.parking].places[res.place] = 0;
  publier("res/" + res.parking + "/" + res.place, "0");
  res = null; sauver();
  info = "Ta réservation a expiré (plus de 15 min de retard). La place est libre.";
  return true;
}

/* ---------- Connexion ---------- */
function connecter() {
  if ($("mdp").value === MDP) {
    $("login").classList.add("cache");
    $("entete").classList.remove("cache");
    $("app").classList.remove("cache");
    $("nav").classList.remove("cache");
    ouvert = true; charger(); gps(); render();
  } else {
    $("erreur").textContent = "Mot de passe incorrect. Réessaie.";
  }
}

/* ---------- Affichage ---------- */
function aller(v) { vue = v; render(); window.scrollTo(0, 0); }

function render() {
  if (!ouvert) return;
  var h = "";
  if (vue === "home") h = vHome();
  else if (vue === "detail") h = vDetail();
  else if (vue === "resa") h = vResa();
  else if (vue === "hist") h = vHist();
  else if (vue === "facture") h = vFacture();
  $("app").innerHTML = h;

  var onglets = [["home", "Parkings"], ["resa", "Ma réservation"], ["hist", "Historique"]];
  var n = "";
  for (var i = 0; i < onglets.length; i++) {
    var actif = (vue === onglets[i][0] || (vue === "detail" && i === 0) || (vue === "facture" && i === 2)) ? "actif" : "";
    n += '<button class="' + actif + '" onclick="aller(\'' + onglets[i][0] + '\')">' + onglets[i][1] + '</button>';
  }
  $("nav").innerHTML = n;

  if (vue === "resa" && res && res.etat === "reservee" && typeof QRCode !== "undefined") {
    new QRCode($("qr"), { text: "SMARTPARK|" + res.code + "|" + parkings[res.parking].nom +
      "|PLACE" + (res.place + 1) + "|" + res.jour + "|" + res.arr, width: 170, height: 170 });
  }
}

/* ----- Écran 1 : liste des parkings (les plus proches d'abord) ----- */
function vHome() {
  var h = '<h1 class="t">Parkings près de toi</h1><div class="gps">' + gpsMsg + '</div>' +
          '<button class="petit" onclick="gps()">Utiliser ma position</button>';
  if (info) { h += '<div class="avis">' + info + '</div>'; info = ""; }
  if (res) {
    h += '<div class="bandeau" onclick="aller(\'resa\')"><span>' +
         (res.etat === "en_cours" ? "Stationnement en cours" : "Réservation") +
         ' · place ' + (res.place + 1) + '</span><span>Voir ›</span></div>';
  }
  var ordre = [];
  for (var i = 0; i < parkings.length; i++) ordre.push(i);
  ordre.sort(function (a, b) { return distance(parkings[a]) - distance(parkings[b]); });
  for (var k = 0; k < ordre.length; k++) {
    var j = ordre[k], p = parkings[j], n = libres(p);
    h += '<div class="parking" onclick="ouvrir(' + j + ')"><div><div class="nom">' + p.nom + '</div>' +
         '<div class="info">' + distance(p).toFixed(1) + ' km · ' + trajet(p) + ' min · ' + p.tarif + ' DT/h</div></div>' +
         '<div class="libres' + (n ? "" : " zero") + '">' + n + '<small>libres</small></div></div>';
  }
  return h + '<div class="live">● ' + mqttEtat + '</div>';
}

/* ----- Écran 2 : détail d'un parking + réservation ----- */
function ouvrir(i) {
  cur = i; choix = null; err = "";
  var m = new Date();
  jour = dateLocale(m); arr = heureLocale(m); sor = heureLocale(new Date(m.getTime() + 3600000));
  aller("detail");
}

function htmlChips(p) {
  return '<div class="chip"><b>' + libres(p) + '</b><span>Libres</span></div>' +
         '<div class="chip"><b>' + p.tarif + '</b><span>DT / heure</span></div>' +
         '<div class="chip"><b>' + p.horaires + '</b><span>Horaires</span></div>';
}

function htmlPlan(p) {
  var pp = plusProche(p);
  var h = '<div class="entree">▼ Entrée</div><div class="places">';
  for (var j = 0; j < p.places.length; j++) {
    var s = p.places[j];
    var c = s === 0 ? "libre" : (s === 1 ? "occupee" : "reservee");
    var t = s === 0 ? "Libre" : (s === 1 ? "Occupée" : "Réservée");
    if (choix === j) c += " choisie";
    else if (j === pp) { c += " proche"; t = "Plus proche"; }
    h += '<button class="place ' + c + '"' + (s === 0 ? ' onclick="choisir(' + j + ')"' : " disabled") +
         '>' + (j + 1) + '<small>' + t + '</small></button>';
  }
  h += '</div>';
  if (pp >= 0) h += '<div class="guide">Place libre la plus proche de l’entrée : n° ' + (pp + 1) + '</div>';
  return h;
}

function vDetail() {
  var p = parkings[cur];
  var min = dureeEntre(arr, sor);
  var passe = new Date(jour + "T" + arr).getTime() + 15 * 60000 < Date.now();
  var h = '<button class="retour" onclick="aller(\'home\')">← Retour</button>' +
    '<h1 class="t">' + p.nom + '</h1>' +
    '<div class="sous-titre">' + distance(p).toFixed(1) + ' km · ' + trajet(p) + ' min · ' + p.offre + '</div>' +
    '<div class="chips" id="chips" style="margin-top:12px">' + htmlChips(p) + '</div>' +
    '<div id="plan">' + htmlPlan(p) + '</div>' +
    '<div class="bloc"><label class="champ">Date d\'arrivée' +
    '<input type="date" value="' + jour + '" min="' + dateLocale(new Date()) + '" onchange="changer(\'jour\',this.value)"></label>' +
    '<div class="deux"><label class="champ">Heure d\'arrivée' +
    '<input type="time" value="' + arr + '" onchange="changer(\'arr\',this.value)"></label>' +
    '<label class="champ">Heure de sortie' +
    '<input type="time" value="' + sor + '" onchange="changer(\'sor\',this.value)"></label></div>';
  if (passe) h += '<div class="erreur">Cette heure d\'arrivée est déjà passée.</div>';
  else if (min > 0) {
    h += '<div class="ligne"><span>Durée' + (sor < arr ? " (sortie le lendemain)" : "") + '</span><b>' + duree(min) + '</b></div>' +
         '<div class="ligne"><span>Coût estimé</span><span class="prix">' + (p.tarif * min / 60).toFixed(3) + ' DT</span></div>';
  } else h += '<div class="erreur">Choisis une durée supérieure à 0.</div>';
  h += '</div>';
  if (err) { h += '<div class="erreur">' + err + '</div>'; err = ""; }
  var ok = choix !== null && min > 0 && !passe;
  return h + '<button onclick="reserver()"' + (ok ? "" : " disabled") + '>' +
         (choix === null ? "Choisis une place libre" : "Réserver la place " + (choix + 1)) + '</button>';
}

function choisir(j) { choix = j; render(); }
function changer(champ, v) {
  if (champ === "jour") jour = v; else if (champ === "arr") arr = v; else sor = v;
  render();
}

function reserver() {
  if (res) { err = "Tu as déjà une réservation. Annule-la d'abord."; render(); return; }
  parkings[cur].places[choix] = 2;
  publier("res/" + cur + "/" + choix, "2");                 // voyant clignotant pour tout le monde
  res = { parking: cur, place: choix, jour: jour, arr: arr, sor: sor, code: code(), etat: "reservee", extra: 0 };
  sauver(); choix = null; aller("resa");
}

/* ----- Écran 3 : ma réservation (QR) ou stationnement en cours ----- */
function minutesEnCours() { return (Date.now() - res.entree) / 60000 + res.extra; }

function vResa() {
  if (!res) return '<h1 class="t">Ma réservation</h1><div class="bloc">Aucune réservation en cours.<button onclick="aller(\'home\')">Chercher un parking</button></div>';
  var p = parkings[res.parking];
  if (res.etat === "en_cours") {
    return '<h1 class="t">Stationnement en cours</h1><div class="bloc"><div class="nom">' + p.nom + '</div>' +
      '<div class="info"><span class="voyant rouge"></span>Place ' + (res.place + 1) + ' occupée · entrée à ' + heureLocale(new Date(res.entree)) + '</div>' +
      '<div class="ligne"><span>Durée</span><b id="tps"></b></div>' +
      '<div class="ligne"><span>Montant en cours</span><span class="prix" id="mnt"></span></div></div>' +
      '<button class="demo" onclick="res.extra+=30;sauver();tick()">Démo : avancer de 30 min</button>' +
      '<button onclick="sortir()">Quitter et payer</button>';
  }
  var limite = heureLocale(new Date(new Date(res.jour + "T" + res.arr).getTime() + 15 * 60000));
  var cout = (p.tarif * dureeEntre(res.arr, res.sor) / 60).toFixed(3);
  return '<h1 class="t">Ma réservation</h1><div class="bloc"><div class="nom">' + p.nom + '</div>' +
    '<div class="info"><span class="voyant orange"></span>Place ' + (res.place + 1) + ' réservée · voyant clignotant · ' + formatDate(res.jour) + '</div>' +
    '<div id="qr" class="qr"></div><div class="info" style="text-align:center">Code : <b>' + res.code + '</b></div></div>' +
    '<div class="bloc"><div class="ligne" style="margin-top:0"><span>Arrivée</span><b>' + res.arr + '</b></div>' +
    '<div class="ligne"><span>Sortie prévue</span><b>' + res.sor + '</b></div>' +
    '<div class="ligne"><span>Coût estimé</span><b>' + cout + ' DT</b></div></div>' +
    '<div class="info" style="margin-bottom:8px">Arrive avant ' + limite + ' sinon la réservation est annulée.</div>' +
    '<button class="demo" onclick="arriver()">Démo : j’arrive (scan du QR)</button>' +
    '<button class="annuler" onclick="annuler()">Annuler la réservation</button>';
}

function arriver() {
  publier("res/" + res.parking + "/" + res.place, "0");       // la réservation est terminée
  publier(res.parking + "/" + res.place, "1");                // le capteur détecte la voiture
  res.etat = "en_cours"; res.entree = Date.now(); res.extra = 0;
  parkings[res.parking].places[res.place] = 1;
  sauver(); render();
}

function annuler() {
  if (!confirm("Annuler cette réservation ?")) return;
  parkings[res.parking].places[res.place] = 0;
  publier("res/" + res.parking + "/" + res.place, "0");
  res = null; sauver(); info = "Réservation annulée. La place est de nouveau libre.";
  aller("home");
}

/* ----- Sortie, facture et historique ----- */
function sortir() {
  var p = parkings[res.parking];
  var m = Math.max(1, Math.round(minutesEnCours()));
  hist.unshift({ nom: p.nom, place: res.place + 1, date: formatDate(res.jour),
    entree: heureLocale(new Date(res.entree)), sortie: heureLocale(new Date(res.entree + m * 60000)),
    mins: m, tarif: p.tarif, total: p.tarif * m / 60 });
  p.places[res.place] = 0;
  publier(res.parking + "/" + res.place, "0");                // le capteur ne voit plus la voiture
  res = null; sauver(); aller("facture");
}

function vFacture() {
  var f = hist[0];
  if (!f) return vHist();
  return '<h1 class="t">Facture</h1><div class="bloc"><div class="nom">' + f.nom + '</div>' +
    '<div class="info">' + f.date + ' · place ' + f.place + '</div>' +
    '<div class="ligne"><span>Entrée</span><b>' + f.entree + '</b></div>' +
    '<div class="ligne"><span>Sortie</span><b>' + f.sortie + '</b></div>' +
    '<div class="ligne"><span>Durée</span><b>' + duree(f.mins) + '</b></div>' +
    '<div class="ligne"><span>Tarif</span><b>' + f.tarif + ' DT/h</b></div>' +
    '<div class="ligne"><span>Total à payer</span><span class="prix">' + f.total.toFixed(3) + ' DT</span></div></div>' +
    '<button onclick="aller(\'home\')">Retour aux parkings</button>';
}

function vHist() {
  var h = '<h1 class="t">Historique</h1>';
  if (!hist.length) return h + '<div class="bloc">Aucun stationnement pour le moment. Ta première facture apparaîtra ici.</div>';
  for (var i = 0; i < hist.length; i++) {
    var f = hist[i];
    h += '<div class="parking" style="cursor:default"><div><div class="nom">' + f.nom + '</div><div class="info">' +
         f.date + ' · place ' + f.place + ' · ' + duree(f.mins) + '</div></div><b>' + f.total.toFixed(3) + ' DT</b></div>';
  }
  return h;
}

/* ---------- Temps réel ---------- */
// Chaque seconde : met à jour le montant et vérifie les 15 min
function tick() {
  if (!ouvert) return;
  if (expiree()) { vue = "home"; render(); return; }
  if (vue === "resa" && res && res.etat === "en_cours") {
    var m = minutesEnCours();
    $("tps").textContent = duree(m);
    $("mnt").textContent = (parkings[res.parking].tarif * m / 60).toFixed(3) + " DT";
  }
}
setInterval(tick, 1000);

/* ---------- MQTT : places en temps réel ---------- */
// Doit être IDENTIQUE dans capteur.html (change-le par un mot à toi)
var PREFIXE = "smartpark-ghofrane-2026";
var mqttEtat = "Connexion MQTT…";
var client = mqtt.connect("wss://broker.hivemq.com:8884/mqtt");

client.on("connect", function () {
  mqttEtat = "Connecté à MQTT (temps réel)";
  client.subscribe(PREFIXE + "/#");          // on écoute tous les parkings
  if (ouvert && vue === "home") render();
});
client.on("close", function () {
  mqttEtat = "MQTT déconnecté";
  if (ouvert && vue === "home") render();
});

// Message reçu : topic = PREFIXE/parking/place, valeur = "1" (occupée) ou "0" (libre)
// Envoie un message MQTT (si on est connecté)
function publier(sujet, valeur) {
  if (client && client.connected) client.publish(PREFIXE + "/" + sujet, valeur, { retain: true });
}

client.on("message", function (topic, message) {
  var m = topic.split("/");
  var valeur = message.toString();
  var i, j;

  if (m[1] === "res") {                         // PREFIXE/res/parking/place : réservation
    i = Number(m[2]); j = Number(m[3]);
    var q = parkings[i];
    if (!q || isNaN(j) || j < 0 || j >= q.places.length) return;
    if (res && res.parking === i && res.place === j) return;    // ma propre réservation
    if (valeur === "2" && q.places[j] === 0) q.places[j] = 2;
    else if (valeur === "0" && q.places[j] === 2) q.places[j] = 0;
    else return;
  } else {                                      // PREFIXE/parking/place : capteur
    i = Number(m[1]); j = Number(m[2]);
    var c = parkings[i];
    if (!c || isNaN(j) || j < 0 || j >= c.places.length) return;
    if (c.places[j] === 2) return;                              // place réservée
    if (res && res.parking === i && res.place === j) return;    // ma place
    c.places[j] = valeur === "1" ? 1 : 0;
  }

  var p = parkings[i];
  if (!ouvert) return;
  if (vue === "home") render();
  else if (vue === "detail" && cur === i) {
    if (choix === j && p.places[j] !== 0) { choix = null; render(); }
    else { $("chips").innerHTML = htmlChips(p); $("plan").innerHTML = htmlPlan(p); }
  }
});
