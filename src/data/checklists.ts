// Checklists des avions du club, recopiées des check-lists papier (PDF dans « Documents des avions ») :
// - « DR400-120 » (F-GCAL, F-BXEK, janvier 2024)
// - « DR300 » (F-BTBS, F-BTBJ DR315… même document que le DR400 à quelques lignes près)
// - « Jodel D120 » (F-BIXA), check-list propre à cet avion.
// Toute correction se fait ici : l'outil plein écran (/membre/checklists/) lit ce fichier.

/** Une ligne : [action, valeur attendue]. Une valeur vide = ligne sans valeur (ex. « Choix du terrain »). */
export type Ligne = [string, string?];
/** Bloc de lignes précédé d'une condition (« Si la panne persiste : »), comme dans l'e-QRH. */
export type Bloc = { si: string; l: Ligne[] };
/** Texte simple, non cochable (rappel, consigne). */
export type Note = { note: string; fort?: boolean };
export type Element = Ligne | Bloc | Note;
export type Checklist = { id: string; t: string; e: Element[] };
export type Groupe = { g: string; cl: Checklist[] };
export type Tableau = { t: string; tete?: string[]; l: string[][]; note?: string };
export type Famille = {
  nom: string;
  prevol: Groupe[];
  normales: Groupe[];
  abn: Groupe[];
  ops: Tableau[];
  /** Briefings (départ, sécurité, point tournant, arrivée) : rangés dans l'onglet OPS, tirés des C/L normales. */
  briefings?: Groupe[];
};

const id = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cl = (t: string, e: Element[]): Checklist => ({ id: id(t), t, e });

/* ===================================================================================== */
/* DR400-120 (et DR300 : mêmes check-lists, différences reprises plus bas)               */
/* ===================================================================================== */

const prevolRobin: Groupe[] = [
  { g: 'Préparation', cl: [
    cl('Préparation du vol', [
      ['Météo', 'TEMSI / WINTEM / METAR / TAF'],
      ['Information aéronautique', 'Cartes VAC / NOTAM'],
      ['Zones réglementées', 'Carte AZBA'],
      { note: 'Décision : réglementaire, réalisable, raisonnable, rentable' },
      ['Route', 'Local / navigation / choix piste'],
      ['Carburant', 'Calculé'],
      ['Devis de masse et centrage', 'Effectué'],
      ['Plan de vol', 'Selon besoin'],
      ['Documents avion', 'À bord'],
    ]),
  ] },
  { g: 'Préparation intérieur et extérieur', cl: [
    cl('En arrivant à l’avion', [
      ['Symétrie des amortisseurs', 'Contrôlée'],
      ['État des pneumatiques', 'Vérifié'],
      ['Cache pitot, prises statiques', 'Enlevés'],
      ['Purge premier vol', 'Effectuée'],
    ]),
    cl('Vérification cabine', [
      ['Commandes', 'Débloquées'],
      ['Plancher avant', 'Pas d’objet'],
      ['Volets', 'Essayés puis sortis'],
      ['Magnétos', 'OFF clé enlevée'],
      ['Batterie', 'ON'],
      ['Quantité carburant', 'Cohérence de la jauge'],
      ['Pompe électrique', 'ON - OFF après contrôle'],
      ['Phare d’atterrissage', 'ON - OFF après contrôle'],
      ['Phare de roulage', 'ON - OFF après contrôle'],
      ['Anticollision', 'ON - OFF après contrôle'],
      ['Feux de navigation', 'ON - OFF après contrôle'],
      ['Avertisseur décrochage', 'Contrôlé'],
      ['Batterie', 'OFF'],
      ['Trim', 'Débattement vérifié, réglé neutre'],
    ]),
    cl('Visite pré-vol', [
      ['Bouchon essence', 'Fermé, verrouillé'],
      ['Prise statique gauche', 'Non obstruée'],
      ['Mise à l’air libre réservoir', 'Non obstruée'],
      ['Gouverne de profondeur', 'État, fixations, débattements'],
      ['Gouverne de direction', 'État contrôlé'],
      ['Compensateur', 'Débattement contrôlé'],
      ['Antennes VOR, VHF', 'Contrôlées'],
      ['Prise statique droite', 'Non obstruée'],
      ['Volet droit', 'État, jeux, fixations'],
      ['Aileron droit', 'État, jeux, fixations, sens'],
      ['Saumon droit', 'Contrôlé'],
      ['Bord d’attaque droit', 'Contrôlé'],
      ['Carénage de train', 'État contrôlé'],
      ['Train principal droit', 'Pression, usure contrôlées'],
      ['Niveau d’huile', 'Vérifié, bouchon vissé, trappe refermée'],
      ['Fixations capot', 'Contrôlées'],
      ['Hélice', 'Absence de crique'],
      ['Cône hélice', 'État, fixations, absence de jeu'],
      ['Entrée d’air', 'Non obstruée'],
      ['Courroie alternateur', 'Tension contrôlée'],
      ['Carénage de train', 'État contrôlé'],
      ['Train avant', 'Pression, usure contrôlées'],
      ['Pot d’échappement', 'Fixations, absence de jeu'],
      ['Verrière', 'État, propreté contrôlés'],
      ['Carénage de train', 'État contrôlé'],
      ['Train principal gauche', 'Pression, usure contrôlées'],
      ['Tube pitot', 'Non obstrué'],
      ['Bord d’attaque gauche', 'Contrôlé'],
      ['Saumon gauche', 'Contrôlé'],
      ['Aileron gauche', 'État, jeux, fixations'],
      ['Volet gauche', 'État, jeux, fixations'],
    ]),
  ] },
];

const normalesRobin = (o: { rechauffePoste: string; pompeMer: string; pompeApres: string }): Groupe[] => [
  { g: 'Au sol', cl: [
    cl('Vérification poste', [
      ['Volets', 'Rentrés'], ['Robinet essence', 'Ouvert'], ['Compensateur', 'Neutre'], ['Frein', 'Serré'],
      ['Anticollision', 'ON'], ['Indicateur de virage', '(si équipé) OFF'], ['Feux de nav', 'OFF'], ['Phares', 'OFF'],
      ['Batterie', 'ON'], ['Alternateur', 'OFF'], ['Mixture', 'Poussée'], ['Réchauffage carburation', o.rechauffePoste],
      ['Pompe électrique', 'OFF'], ['Disjoncteurs', 'Enclenchés'], ['Horamètre', 'Vérifié'],
      ['Autonomie / heure de posé maxi', 'Vérifiée / annoncée'], ['Panneau d’alarmes', '(si équipé) Testé'],
      ['Batterie', 'OFF'], ['Manette de gaz', 'Réduit'], ['Altimètre', 'Réglé'], ['Master radio', 'OFF'],
      ['Balise portable d’urgence', 'À bord et accessible'], ['Trousse de secours', 'À bord et accessible'],
    ]),
    cl('Avant mise en route', [
      ['Barre de tractage', 'Retirée'], ['Freins', 'Serrés'], ['Contact magnétos', 'Sur Both'], ['Gaz', 'Réduits'],
      ['Batterie', 'ON'], [o.pompeMer, 'ON'], ['Abords', 'Dégagés'],
    ]),
    cl('Mise en route normale', [
      { note: 'Fourche enlevée et personne devant', fort: true },
      ['Freins', 'Frein serré'], ['Gaz', 'Injections à la demande, puis 1 cm'], ['Démarreur', '10 s maxi'],
      ['Régime moteur', 'Maxi 1200 tr/min'], ['Pression d’huile monte', 'Vérifiée - OK'],
      [o.pompeApres, 'OFF, pression contrôlée'], ['Alternateur', 'ON, charge contrôlée'],
      { si: 'Si la pression d’huile ne monte pas dans les 30 secondes', l: [['Mixture', 'Étouffoir'], ['Magnétos', 'OFF'], ['Batterie', 'OFF']] },
      { note: 'Si feu moteur : voir [[procédure d’urgence|feu-moteur]]. Moteur noyé : voir [[onglet ABN|moteur-noye-au-demarrage]].' },
    ]),
    cl('Après mise en route', [
      ['Pression d’huile', 'Vérifiée'], ['Contact magnétos', 'Both'], ['Régime moteur', '1200 tr/min'], ['Alternateur', 'ON'],
      ['Charge batterie', 'Vérifiée'], ['Indicateur de virage', '(si équipé) ON'], ['Dépression gyro', 'Vérifiée'],
      ['Panneau d’alarme', 'Vérifié'], ['Master radio', 'ON'], ['Radio', 'Vérifiée ON'], ['DME', '(si équipé) Vérifié ON'],
      ['Transpondeur', 'Vérifié ON & 7000'], ['Ceintures', 'Attachées'], ['Feux de nav', 'ON ou OFF'],
    ]),
    cl('Briefing départ', [
      ['Roulage vers la piste et zone de point fixe', 'Points sensibles'],
      ['Altitude de montée initiale', 'Déterminée'], ['Virage au cap', 'Déterminé'], ['Altitude de sécurité', 'Déterminée'],
      ['ETA 1er point de nav ou zone de travail', 'Déterminé'],
      { si: 'Si présence de passager(s)', l: [['Briefing passagers', 'Effectué']] },
    ]),
    cl('Essais moteur', [
      ['Freins', 'Serrés'], ['Phare de roulage', 'OFF'], ['Pression et température huile', 'Contrôlées'],
      ['Réchauffage carburateur', 'OFF (poussée)'], ['Régime moteur', '1800 tr/min'], ['Dépression gyro', 'Contrôlée'],
      ['Essais magnétos\nBoth › L › R › Both', 'Chute < 125 tr/min\nDelta max 50 tr/min'],
      ['Réchauffage carburateur', 'Essayé et repoussé froid'], ['Ralenti', 'Stable 600/800 tr/min'],
      ['Régime moteur', '1200 tr/min'], ['Freins', 'Desserrés'],
    ]),
    cl('Roulage', [['Freins', 'Essayés'], ['Instruments gyro', 'Vérifiés']]),
    cl('Briefing sécurité', [
      ['Vitesse de décollage', 'Déterminée'],
      ['Panne avant 100 km/h', 'Effectuer un ARRÊT'],
      { si: 'Panne après 100 km/h', l: [
        ['Panne mineure', 'Circuit adapté'],
        ['Panne majeure', 'Atterrissage secteur avant, 135 km/h'],
        ['Panne radio', 'C/L adaptée, circuit adapté et atterrissage'],
      ] },
    ]),
    cl('Avant décollage', [
      ['Freins', 'Serrés'], ['Briefings', 'Effectués'], ['Essais moteur', 'Effectués'], ['Contact', 'Both'],
      ['Compensateur', 'Neutre'], ['Réchauffage carburation', 'OFF (poussée)'], ['Commandes', 'Libres et dans le bon sens'],
      ['Ceintures', 'Attachées'], ['Huile', 'Pression et température'], ['Robinet essence', 'Ouvert'], ['Pompe essence', 'ON'],
      ['Mixture', 'Poussée'], ['Heure d’atterrissage maximum', 'Notée'], ['Verrière', 'Fermée / verrouillée'],
      ['Volets', '1 cran'], ['Batterie', 'ON'], ['Alternateur', 'ON'], ['Charge', 'Vérifiée'], ['Phares', 'ON ou OFF'],
      ['Altimètre', 'Réglé QNH'], ['Radio', 'Réglée'], ['DME', '(si équipé) Réglé'], ['Transpondeur', 'ALT'],
      ['Conservateur de cap', 'Vérifié'],
    ]),
    cl('Alignement', [['Phare d’atterrissage', 'ON'], ['Directionnel', 'Recalé sur QFU']]),
  ] },
  { g: 'En vol', cl: [
    cl('Après décollage', [
      ['Pompe électrique', 'OFF'], ['Pression d’essence', 'Vérifiée'], ['Volets', 'Rentrés'], ['Phare', 'Selon nécessité'],
      ['Puissance de montée', 'Affichée'], ['Réchauffage carburation', 'OFF (poussée)'], ['Paramètres moteur', 'Vérifiés'],
      ['Montée', '130 km/h mini'],
    ]),
    cl('Croisière', [['Altimètre', 'Réglé'], ['Mixture', 'Réglée'], ['Puissance croisière', 'Affichée'], ['Paramètres moteur', 'Vérifiés']]),
    cl('Point tournant', [
      ['Top', 'Le chrono repart'], ['Heure de passage', 'Notée'], ['Prochain cap', 'Affiché'], ['Altitude ou niveau de vol', 'Affiché'],
      ['Message radio', 'Effectué'], ['Nouvelle estimée', 'Calculée'], ['Gestion carburant', 'Vérifiée'], ['Paramètres moteur', 'Vérifiés'],
    ]),
    cl('Briefing arrivée', [
      { si: 'Trajectoire', l: [['Début de descente', 'Déterminé'], ['Altitude de sécurité', 'Déterminée'], ['Type d’intégration', 'Déterminé']] },
      { si: 'Performances', l: [['Longueur de piste disponible', 'Identifiée'], ['Longueur de piste nécessaire', 'Déterminée'], ['Vitesse d’approche', 'Déterminée'], ['Sens de dégagement de la piste', 'Déterminé']] },
      { si: 'Remise de gaz', l: [['Trajectoire de remise des gaz', 'Briefée'], ['Panne radio', '[[C/L secours|panne-radio]]']] },
    ]),
    cl('Avant descente', [['Altimètre', 'Réglé'], ['Mixture', 'Réglée']]),
    cl('Approche', [['Volets', '1 cran'], ['Pompe électrique', 'ON'], ['Phares', 'ON'], ['Réchauffage carburation', 'ON ou OFF'], ['Mixture', 'Poussée']]),
    cl('Avant atterrissage', [['Volets', '2 crans'], ['Réchauffage carburation', 'ON ou OFF'], ['Pompe électrique', 'ON']]),
    cl('Remise de gaz', [
      ['Assiette', 'Montée'], ['Régime moteur', 'Plein gaz'], ['Réchauffage carburation', 'OFF (poussée)'], ['Volets', '1 cran'],
      ['Phares', 'Selon nécessité'], ['Montée', '130 km/h mini'],
    ]),
  ] },
  { g: 'Arrivée', cl: [
    cl('Après atterrissage', [
      ['Compensateur', 'Neutre'], ['Heure d’atterrissage', 'Notée'], ['Volets', 'Rentrés'], ['Phares', 'Selon nécessité'],
      ['Pompe électrique', 'OFF'], ['Réchauffage carburation', 'OFF (poussée)'],
    ]),
    cl('Au parking', [
      ['Frein de parc', 'Serré ou desserré'], ['Master radio', 'OFF'], ['Phares / feux de navigation', 'OFF'],
      ['Indicateur de virage', '(si équipé) OFF'], ['Régime', '< 1000 tr/min'],
      ['Magnétos : essai coupure', 'Both › L › R › OFF › Both'], ['Régime moteur', '1200 tr/min'], ['Mixture', 'Pauvre (tirée)'],
      ['Anticollision', 'ON'], ['Alternateur', 'OFF'], ['Volets', 'Sortis'], ['Batterie', 'OFF'], ['Horamètre', 'Noté'], ['Clé', 'Enlevée'],
    ]),
  ] },
];

const abnRobin: Groupe[] = [
  { g: 'Moteur', cl: [
    cl('Panne moteur au décollage', [
      ['Vitesse', '135 km/h'],
      { si: 'Perte de puissance, régime > 2000 tr/min', l: [['Passage vent arrière et atterrissage']] },
      { si: 'Perte de puissance, régime < 2000 tr/min', l: [
        ['Jusqu’à 300 ft', 'Atterrissage forcé droit devant (30° de part et d’autre)'],
        ['De 300 à 600 ft', 'Recherche de panne (essence, pompe, magnétos, réchauffe carbu)'],
        ['Atterrissage forcé', 'Secteur 120° avant'],
      ] },
      ['Balise ELT', 'Activer'],
    ]),
    cl('Panne moteur en vol', [
      ['Finesse max', '135 km/h'], ['Robinet essence', 'Ouvert'], ['Pompe électrique', 'ON'], ['Réchauffe carbu', 'Tirée'], ['Contacts magnétos', 'Both'],
      { si: 'Si la panne persiste', l: [['C/L Atterrissage moteur en panne', 'Effectuer'], ['Balise ELT', 'Activer']] },
    ]),
    cl('Atterrissage moteur en panne', [
      ['Finesse max', '135 km/h'], ['Choix du terrain'], ['Recherche de la panne'], ['Message de détresse'], ['Transpondeur', '7700'],
      ['Ceintures', 'Serrées'], ['Robinet essence', 'Fermé'], ['Mixture', 'Tirée'], ['Contacts magnétos', 'OFF'], ['Alternateur', 'OFF'],
      ['Batterie (en finale)', 'OFF'], ['Balise ELT', 'Activer'],
    ]),
    cl('Atterrissage en campagne moteur en marche', [
      ['Choix du terrain'], ['Message de détresse'], ['Transpondeur', '7700'], ['Ceintures', 'Serrées'],
      { si: 'Dès l’atterrissage assuré', l: [['Robinet essence', 'Fermé'], ['Mixture', 'Tirée'], ['Contact magnétos', 'OFF'], ['Alternateur', 'OFF']] },
    ]),
    cl('Moteur noyé au démarrage', [
      ['Pompe électrique', 'OFF'], ['Mixture', 'Étouffoir (tirée)'], ['Gaz', 'Plein gaz'], ['Démarreur', 'Actionné'],
      { si: 'Dès que le moteur démarre', l: [['Mixture et gaz', 'Plein riche et 1 cm']] },
    ]),
  ] },
  { g: 'Feu / fumée', cl: [
    cl('Feu moteur', [
      ['Robinet essence', 'Fermé'], ['Régime', 'Plein gaz'], ['Contact magnétos', 'OFF dès l’arrêt moteur'],
      ['C/L Atterrissage moteur en panne', 'Effectuer'],
    ]),
    cl('Fumée en vol', [
      ['Disjoncteurs', 'Vérifier s’ils sont tous enclenchés'], ['Servitudes électriques', 'Toutes coupées'], ['Alternateur', 'OFF'], ['Batterie', 'OFF'],
      { si: 'Si la fumée disparaît', l: [['Servitudes', 'Rebrancher une à une'], ['Circuit en défaut détecté', 'OFF']] },
      { si: 'Si la fumée ne disparaît pas', l: [['Batterie', 'ON'], ['Radio', 'ON'], ['Procédure feu moteur', 'Effectuer']] },
    ]),
  ] },
  { g: 'Électrique', cl: [
    cl('Panne alternateur', [
      { note: 'Si décharge constatée' },
      ['Alternateur', 'Vérifié ON'], ['Disjoncteurs', 'Vérifiés'],
      { si: 'Si la panne disparaît', l: [['Poursuivre le vol', 'Sans restriction']] },
      { si: 'Si la panne persiste', l: [['Alternateur', 'OFF'], ['Disjoncteurs', 'OFF'], ['Feux de nav', 'OFF'], ['Anticollision', 'ON ou OFF'], ['Transpondeur', 'ON ou OFF']] },
      { note: 'Se poser sur le terrain le plus approprié : la batterie n’est plus rechargée. Si surcharge constatée : idem « si la panne persiste ».', fort: true },
    ]),
  ] },
  { g: 'Radio', cl: [
    cl('Panne radio', [
      ['Batterie', 'ON'], ['Disjoncteurs', 'Vérifiés'], ['Radio', 'ON'], ['Casque et micro', 'Vérifiés'],
      { si: 'Si la panne persiste', l: [['Toutes les fréquences en vigueur', 'Essayer'], ['Transpondeur', '7600'], ['Continuer à émettre']] },
      { si: 'En circuit d’aérodrome', l: [['Continuer selon la dernière clairance reçue'], ['Messages de position', 'Faire'], ['Surveillance du ciel'], ['Atterrissage complet']] },
      { si: 'En navigation', l: [['Atterrir sur un aérodrome non contrôlé'], ['Messages de position', 'Faire'], ['Surveillance du ciel']] },
    ]),
  ] },
  { g: 'Huile', cl: [
    cl('Panne d’huile', [
      { note: 'Voyant allumé' },
      ['Température', 'Vérifiée'],
      { si: 'Si température normale', l: [['Régime', 'Réduire à 2000 tr/min'], ['Rejoindre le terrain le plus proche'], ['Surveiller les paramètres']] },
      { si: 'Si température élevée', l: [['Régime', 'Réduire au ralenti'], ['Atterrir le plus vite possible']] },
      { si: 'Si température > 120 °C', l: [['Couper le moteur'], ['C/L Atterrissage moteur en panne', 'Effectuer']] },
    ]),
    cl('Température d’huile anormale', [
      ['Pression d’huile', 'Vérifiée'],
      { si: 'Si pression normale', l: [['Régime', 'Réduire à 2000 tr/min'], ['Rejoindre le terrain le plus proche'], ['Surveiller les paramètres']] },
      { si: 'Si voyant allumé', l: [['Régime', 'Réduire au ralenti'], ['Atterrir le plus vite possible']] },
      { si: 'Si température > 120 °C', l: [['Couper le moteur'], ['C/L Atterrissage moteur en panne', 'Effectuer'], ['Balise ELT', 'Activer']] },
    ]),
  ] },
  { g: 'Divers', cl: [
    cl('Sortie de vrille', [['Gaz', 'Réduits à fond'], ['Gauchissement', 'Au neutre'], ['Direction', 'À fond à l’opposé'], ['Profondeur', 'Au neutre']]),
  ] },
];

const opsRobin: Tableau[] = [
  { t: 'Vitesses d’utilisation (km/h)', tete: ['', 'Volets', 'km/h'], l: [
    ['Finesse max', 'Rentrés', '135'], ['Décollage normal (Vr)', '1er cran', '100'], ['Montée initiale', '1er cran', '130'],
    ['Montée normale', 'Rentrés', '145'], ['Montée Vz max', 'Rentrés', '145'], ['Montée pente max', '1er cran', '130'],
    ['Approche finale', '1er cran', '130'], ['Approche finale', '2e cran', '120'],
  ] },
  { t: 'Vitesses maximum', l: [['Vfe', 'Volets sortis', '170'], ['Vno', 'Opération normale', '260'], ['Vne', 'Ne jamais dépasser', '308'], ['Vent de travers démontré', '', '22 kt']] },
  { t: 'Décrochage (km/h)', tete: ['Inclinaison', '0°', '30°', '45°', '60°'], l: [
    ['Vs1 lisse', '95', '101', '112', '133'], ['Vs1 volets décollage', '90', '95', '106', '124'], ['Vs0 volets atterrissage', '85', '89', '103', '117'],
  ] },
  { t: 'Vol lent 1,3 Vs (km/h)', tete: ['Inclinaison', '0°', '30°', '45°', '60°'], l: [
    ['Volets rentrés', '124', '132', '146', '173'], ['Volets 1 cran', '117', '123', '138', '162'], ['Volets 2 crans', '111', '116', '134', '152'],
  ] },
  { t: 'Paramètres d’utilisation', tete: ['', 'Vi km/h', 'Régime', 'Volets'], l: [
    ['Décollage normal (1,1 Vs)', '100', 'Plein gaz (2200 mini)', '15°'], ['Montée initiale', '140', 'Plein gaz', '15°'],
    ['Montée normale', '150', 'Plein gaz', '0°'], ['Montée pente max', '130', 'Plein gaz', '15°'], ['Montée Vz max', '140', 'Plein gaz', '0°'],
    ['Croisière 75 % (2500 ft)', '200', '2500', '0°'], ['Croisière 75 % (5000 ft)', '208', '2500', '0°'],
    ['Attente palier', '150', '1900', '0°'], ['Approche palier', '150', '2000', '15°'], ['Approche descente −500 ft/min', '150', '1500', '15°'],
    ['Finale volets 0°', '130', '', '0°'], ['Finale volets 15°', '130', 'À la demande', '15°'], ['Finale normale', '120', '', '60°'], ['Finale 1,3 Vs0', '110', '', '60°'],
    ['Plané tout réduit', '140', 'Réduit', '15° / 1 cran'],
  ], note: 'Remise de gaz : rentrée des volets vers 15° si Vi > 105 km/h et Vz > 0. Croisière : 25 l/h, mélange réglé.' },
  { t: 'Majoration de vitesse en finale (vent effectif Ve)', l: [['Ve < 10 kt', '0 ou 1/3 Ve'], ['10 à 19 kt', '+10 km/h ou 1/3 Ve'], ['Ve > 20 kt', '+20 km/h ou 1/3 Ve']] },
  { t: 'Performances', l: [['Décollage', '535 m'], ['Atterrissage', '460 m']], note: 'À 900 kg, 15 °C, vent nul, piste en dur sèche. T° standard + 20 : coefficient 1,15 (et 1,3 de sécurité). Exemple 30 °C : 535 m × 1,45 = 775 m.' },
  { t: 'Carburant', l: [['Capacité totale', '110 l'], ['Inutilisable', '10 l'], ['Utilisable', '100 l'], ['Consommation à 75 %', '25 l/h'], ['Autonomie', '4 h 00']], note: 'Règle ACBT : réserve finale obligatoire à l’atterrissage, et 15 min de vol en plus recommandées.' },
  { t: 'Masse et centrage', l: [['Masse maximale décollage et atterrissage', '900 kg'], ['Masse à vide type', '580 kg'], ['Soute arrière maxi', '40 kg']], note: 'Consulter la fiche de pesée et centrage de l’avion.' },
  { t: 'Facteurs de charge limites', tete: ['Catégorie', 'Lisse', 'Volets sortis'], l: [['N', '−1,9 à +3,8', '0 à 2'], ['U', '−2,2 à +4,4', '0 à 2']] },
];

const robin = (nom: string, o: { rechauffePoste: string; pompeMer: string; pompeApres: string }): Famille => ({
  nom,
  prevol: prevolRobin,
  normales: normalesRobin(o),
  abn: abnRobin,
  ops: opsRobin,
});

/* ===================================================================================== */
/* Jodel D120 (F-BIXA)                                                                   */
/* ===================================================================================== */

const d120: Famille = {
  nom: 'Jodel D120',
  prevol: [],
  normales: [
    { g: 'Au sol', cl: [
      cl('Vérification poste', [
        ['Compensateur', 'Neutre'], ['Contacts magnétos', 'OFF'], ['Phare', 'OFF'], ['Feux de nav', 'OFF'], ['Anticollision', 'OFF'],
        ['Altimètres', 'Réglés'], ['Horamètre', 'Vérifié'], ['Batterie', 'OFF'], ['Robinet essence', 'Ouvert'], ['Manette des gaz', 'Réduit'],
        ['Réchauffe carbu', 'ON ou OFF'], ['Radio', 'OFF'], ['Transpondeur', 'OFF'],
      ]),
      cl('Avant mise en route', [
        ['Frein de parc', 'Serré'], ['Manche', 'Arrière'], ['Contacts magnétos', '1+2'], ['Mixture', 'Riche'], ['Gaz', 'Réduits'],
        ['Batterie', 'ON'], ['Anticollision', 'ON'], ['Abords', 'Dégagés'],
      ]),
      cl('Après mise en route', [
        ['Pression d’huile', 'Vérifiée'], ['Contacts magnétos', '1+2'], ['Régime moteur', '1400 tr/min'], ['Charge batterie', 'Vérifiée'],
        ['Radio', 'ON'], ['Transpondeur', 'Stand-by'], ['Ceintures', 'Attachées'],
      ]),
      cl('Briefing départ', [
        { si: 'Performances', l: [['Longueur de piste disponible', '……'], ['Longueur de piste nécessaire', '……'], ['Type de décollage', '……']] },
        { si: 'Emergency', l: [
          ['Vitesse de décollage', '70 km/h'], ['Panne avant 70 km/h', 'STOP'],
          ['Panne mineure après 70 km/h', 'Circuit adapté (conditions du jour)'], ['Panne majeure après 70 km/h', 'C/L urgence adaptée'],
          ['Panne radio', 'C/L secours, circuit adapté et atterrissage'],
        ] },
        { si: 'Trajectoire', l: [['Altitude de montée initiale', 'Déterminée'], ['Virage au cap', 'Déterminé'], ['Altitude de sécurité', 'Déterminée'], ['ETA 1er point de nav', 'Déterminé']] },
        { si: 'Si présence de passager(s)', l: [['Briefing passagers', 'Effectué']] },
      ]),
      cl('Roulage', [['Freins', 'Essayés'], ['Compas', 'Vérifié'], ['Heure bloc', 'Notée']]),
      cl('Avant décollage', [
        ['Point fixe', 'Effectué'], ['Briefing départ', 'Effectué'],
        ['A · Atterrisseur', 'Frein de parc'],
        ['C · Contacts', '1+2'], ['Compensateur', 'Neutre'], ['Carburateur', 'ON ou OFF'], ['Commandes', 'Libres et dans le bon sens'], ['Ceintures', 'Attachées'],
        ['H · Huile', 'Pression, température plage verte'],
        ['E · Essence', 'Ouvert, mixture riche, autonomie annoncée'],
        ['V · Verrières', 'Fermées'],
        ['E · Électricité : batterie', 'ON'], ['Charge', 'Vérifiée'],
        ['R · Réglages : altimètres', 'Réglés'], ['Radio', 'Réglée'], ['Transpondeur', 'ALT'],
      ]),
    ] },
    { g: 'En vol', cl: [
      cl('Après décollage', [['Puissance de montée', 'Affichée'], ['Paramètres moteur', 'Vérifiés'], ['Phares', 'OFF']]),
      cl('Croisière', [['Altimètres', 'Réglés'], ['Puissance croisière', 'Affichée'], ['Instruments moteur', 'Vérifiés'], ['Mixture', 'Réglée']]),
      cl('Point tournant', [
        ['Top', 'Le chrono repart'], ['Heure de passage', 'Notée'], ['Prochain cap', 'Affiché'], ['Altitude ou niveau de vol', 'Affiché'],
        ['Message radio', 'Effectué'], ['Nouvelle estimée', 'Calculée'], ['Gestion carburant', 'Vérifiée'], ['Paramètres moteur', 'Vérifiés'],
      ]),
      cl('Briefing arrivée', [
        { si: 'Trajectoire', l: [['Début de descente', 'Déterminé'], ['Altitude de sécurité', 'Déterminée'], ['Type d’intégration', 'Déterminé']] },
        { si: 'Performances', l: [['Longueur de piste disponible', 'Identifiée'], ['Longueur de piste nécessaire', 'Déterminée'], ['Vitesse d’approche', 'Déterminée'], ['Sens de dégagement de la piste', 'Déterminé']] },
        { si: 'Remise de gaz', l: [['Trajectoire de remise de gaz', 'Briefée'], ['Panne radio', '[[C/L secours|panne-radio]]']] },
      ]),
      cl('Avant descente', [['Altimètres', 'Réglés'], ['Mixture', 'Riche']]),
      cl('Avant atterrissage', [['Réchauffe carbu', 'ON ou OFF'], ['Phares', 'ON ou OFF']]),
    ] },
    { g: 'Arrivée', cl: [
      cl('Après atterrissage', [['Transpondeur', 'Stand-by'], ['Compensateur', 'Neutre'], ['Heure d’atterrissage', 'Notée'], ['Phare', 'OFF']]),
      cl('Au parking', [
        ['Frein de parc', 'ON ou OFF'], ['Contacts magnétos', 'OFF, clés retirées'], ['Radio', 'OFF'], ['Transpondeur', 'OFF'], ['Phares', 'OFF'],
        ['Feux de nav', 'OFF'], ['Anticollision', 'OFF'], ['Batterie', 'OFF'],
      ]),
    ] },
  ],
  abn: [
    { g: 'Moteur', cl: [
      cl('Panne moteur au décollage', [
        ['Vitesse', '100 km/h'],
        { si: 'Perte de puissance, régime > 1700 tr/min', l: [['Passage vent arrière et atterrissage']] },
        { si: 'Perte de puissance, régime < 1700 tr/min', l: [
          ['Jusqu’à 300 ft', 'Atterrissage forcé droit devant (30° de part et d’autre)'],
          ['De 300 à 600 ft', 'Recherche de panne (essence, magnétos, réchauffe carbu)'],
          ['Atterrissage forcé', 'Secteur 120° avant'],
        ] },
      ]),
      cl('Panne moteur en vol', [
        ['Vitesse', '100 km/h'], ['Robinet essence', 'Ouvert'], ['Réchauffe carbu', 'Tirée'], ['Contacts magnétos', '1+2'],
        { si: 'Si panne confirmée', l: [['C/L Atterrissage moteur en panne', 'Effectuer']] },
      ]),
      cl('Atterrissage moteur en panne', [
        ['Vitesse', '100 km/h'], ['Choix du terrain'], ['Recherche de la panne'], ['Message de détresse'], ['Transpondeur', '7700'],
        ['Ceintures', 'Serrées'], ['Robinet essence', 'Fermé'], ['Contacts magnétos', 'OFF'], ['Batterie (en finale)', 'OFF'],
      ]),
      cl('Atterrissage en campagne moteur en marche', [
        ['Choix du terrain'], ['Message radio'], ['Transpondeur', '7700'], ['Ceintures', 'Serrées'],
        { si: 'Dès l’atterrissage assuré', l: [['Robinet essence', 'Fermé'], ['Contacts magnétos', 'OFF'], ['Batterie', 'OFF']] },
      ]),
    ] },
    { g: 'Feu / fumée', cl: [
      cl('Feu moteur', [['Robinet essence', 'Fermé'], ['Régime', 'Plein gaz'], ['Contacts magnétos', 'OFF dès l’arrêt moteur'], ['C/L Atterrissage moteur en panne', 'Effectuer']]),
      cl('Fumée en vol', [
        ['Servitudes électriques', 'Toutes coupées'], ['Batterie', 'OFF'], ['Cabine', 'Ventiler'],
        { si: 'Si la fumée disparaît', l: [['Servitudes', 'Rebrancher une à une'], ['Circuit en défaut détecté', 'OFF']] },
        { si: 'Si la fumée ne disparaît pas', l: [['Batterie', 'ON'], ['Radio', 'ON'], ['Procédure feu moteur', 'Effectuer']] },
      ]),
    ] },
    { g: 'Électrique', cl: [
      cl('Panne alternateur', [
        { note: 'Si décharge constatée' },
        ['Au sol', 'Augmenter le régime'], ['En vol', 'Pas d’action pilote'],
        { si: 'Si la panne persiste', l: [['Feux de nav', 'OFF'], ['Phares', 'OFF'], ['Anticollision', 'OFF'], ['Transpondeur', 'ON ou OFF'], ['Au sol', 'Ne pas décoller'], ['En vol', 'Se poser sur le terrain le plus proche']] },
        { note: 'La batterie n’est plus rechargée. Si surcharge constatée : se poser sur le terrain le plus proche.', fort: true },
      ]),
    ] },
    { g: 'Radio', cl: [
      cl('Panne radio', [
        ['Batterie', 'ON'], ['Radio', 'ON'], ['Casques', 'Vérifiés'],
        { si: 'Si la panne persiste (fréquences visibles)', l: [['Toutes les fréquences en vigueur', 'Essayer'], ['Transpondeur', '7600'], ['Continuer à émettre']] },
        { si: 'En circuit d’aérodrome', l: [['Continuer selon la dernière clairance reçue'], ['Messages de position', 'Faire'], ['Surveillance du ciel'], ['Atterrissage complet']] },
        { si: 'En navigation', l: [['Atterrir sur un aérodrome non contrôlé'], ['Messages de position', 'Faire']] },
      ]),
    ] },
    { g: 'Huile', cl: [
      cl('Panne d’huile', [
        { note: 'Pression d’huile faible ou nulle' },
        ['Température', 'Vérifiée (mini 30 °C, maxi 107 °C)'],
        { si: 'Si température normale', l: [['Régime', 'Réduire à 2000 tr/min'], ['Rejoindre le terrain le plus proche'], ['Surveiller les paramètres']] },
        { si: 'Si température élevée', l: [['Régime', 'Réduire à 1700 tr/min'], ['Atterrir le plus vite possible']] },
        { si: 'Si température > 100 °C', l: [['Couper le moteur'], ['C/L Atterrissage moteur en panne', 'Effectuer']] },
      ]),
      cl('Température d’huile anormale', [
        ['Pression d’huile', 'Vérifiée (mini 0,7 kg, maxi 2,6 kg)'],
        { si: 'Si pression normale', l: [['Régime', 'Réduire à 2000 tr/min'], ['Rejoindre le terrain le plus proche'], ['Surveiller les paramètres']] },
        { si: 'Si pression faible', l: [['Régime', 'Réduire à 1700 tr/min'], ['Atterrir le plus vite possible']] },
        { si: 'Si température > 100 °C', l: [['Couper le moteur'], ['C/L Atterrissage moteur en panne', 'Effectuer']] },
      ]),
    ] },
    { g: 'Divers', cl: [
      cl('Sortie de vrille', [['Gaz', 'Réduits à fond'], ['Gauchissement', 'Au neutre'], ['Direction', 'À fond à l’opposé'], ['Profondeur', 'À cabrer (comme sur la check-list papier)']]),
    ] },
  ],
  ops: [
    { t: 'Données déclarées', l: [
      ['Vitesse maxi', '280 km/h'], ['Vitesse de croisière', '180 km/h'], ['Vitesse de décrochage', '55 km/h'], ['Vitesse de décollage', '70 km/h'],
      ['Finesse / panne moteur', '100 km/h'], ['Vent de travers maxi', '15 kt'],
    ] },
    { t: 'Masses et performances', l: [
      ['Masse maxi', '650 kg'], ['Distance de décollage', '340 m'], ['Distance d’atterrissage', '430 m'], ['Facteurs de charge', '+4,4 g / −1,75 g'],
    ] },
    { t: 'Moteur et carburant', l: [
      ['Régime maxi', '2300 tr/min'], ['Point fixe', 'Perte maxi 75 tr/min'], ['Huile', '4 l (conso 0,4 l/h)'], ['Réservoir (utilisable)', '115 l'],
    ] },
    { t: 'Caractéristiques', l: [['Longueur', '6,26 m'], ['Envergure', '8,20 m'], ['Surface alaire', '12,75 m²']] },
    { t: 'Déroutements de Beauvais', tete: ['', 'Rm', 'Dist.', 'Temps', 'Fuel'], l: [
      ['Abbeville', '350', '43 NM', '26 min', '22 l'], ['Amiens', '025', '27 NM', '17 min', '19 l'], ['Compiègne', '095', '27 NM', '17 min', '19 l'],
      ['Rouen', '265', '37 NM', '23 min', '20 l'], ['Pontoise', '190', '22 NM', '14 min', '18 l'],
    ], note: 'Fb = 0,6 (temps sans vent). Fuel : délestage sans vent + 10 %, plus 20 min d’attente et 15 min de réserve finale.' },
  ],
};

/** Sort les briefings et le point tournant des C/L normales pour les mettre dans l'onglet OPS (demande d'Hugo, 2026-12-02). */
const estBriefing = (c: Checklist) => /^briefing|^point tournant/i.test(c.t);
const avecBriefings = (f: Famille): Famille => ({
  ...f,
  normales: f.normales.map((g) => ({ ...g, cl: g.cl.filter((c) => !estBriefing(c)) })).filter((g) => g.cl.length),
  briefings: [{ g: 'Briefings', cl: f.normales.flatMap((g) => g.cl.filter(estBriefing)) }],
});

export const FAMILLES: Record<string, Famille> = {
  dr400: avecBriefings(robin('DR400-120', { rechauffePoste: 'OFF (poussée)', pompeMer: 'Pompe électrique', pompeApres: 'Pompe électrique' })),
  dr300: avecBriefings(robin('DR300', { rechauffePoste: 'OFF', pompeMer: 'Pompe', pompeApres: 'Pompe' })),
  d120: avecBriefings(d120),
};

/** Quelle check-list pour quel avion (par le type écrit dans la fiche de l'avion). */
export function familleDe(type: string, im: string): string {
  if (im === 'F-BIXA' || /d\s?120/i.test(type)) return 'd120';
  if (/dr\s?3/i.test(type)) return 'dr300';
  return 'dr400';
}
