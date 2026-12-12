// Pynchon character pool: one-word names that fit a bot's seat label (twelve
// letters at most, the length of 'Tchitcherine'), from every novel and the
// early stories.
//
// The first 44 are the Stage 1 artifact's list, in its order: keep them first
// and add new names after them, so a table saved in a browser keeps the same
// regulars and brings the same extra two to a table of five or six.
//
// What is left out on purpose: real people who walk through the books (Tesla,
// Franklin, Maskelyne; Mason and Dixon stay, the book is theirs), names that
// read as a card or a call ('Ace', 'Deuce'), ordinary first names a friend at
// the table might have, and the cruder jokes.
//
// The pool lives with the bots, not the interface: a server seating bots at a
// friends' table names them from it too (server/botFill.ts), so a regular is
// the same character, with the same temperament (temperament.ts), wherever
// it sits down.

export const PYNCHON_NAMES = [
  // The original 44.
  'Slothrop', 'Pirate', 'Geli', 'Säure', 'Profane', 'Genghis', 'Yashmeen',
  'Fleetwood', 'Cyprian', 'Sportello', 'Bigfoot', 'Tchitcherine', 'Pökler',
  'Pudding', 'Bodine', 'Fallopian', 'Driblette', 'Cherrycoke', 'Maxine',
  'Mondaugen', 'Wolfmann', 'Harlingen', 'Sphere', 'Stencil', 'Sortilège',
  'Padzhitnoff', 'Werfner', 'Scarsdale', 'Frenesi', 'Prairie', 'Stray',
  'Merle', 'Counterfly', 'Noseworth', 'Blundell', 'Suckling', 'Marvy',
  'Mexico', 'Katje', 'Halfcourt', 'Vibe', 'Ölsch', 'Bummer', 'Etzel',
  // V. (1963)
  'Owlglass', 'Schoenmaker', 'Paola', 'Maijstral', 'Fausto', 'Godolphin', 'Winsome',
  'Eigenvalue', 'Fina', 'Slab', 'Itague', 'Porcépic', 'Foppl', 'Weissmann', 'Gaucho',
  'Mantissa', 'Porpentine', 'Goodfellow', 'Lepsius', 'Moldweorp', 'Chiclitz',
  'Charisma', 'Zeitsuss', 'Fairing', 'Demivolt', 'Mehemet', 'Dnubietna', 'Pappy',
  'Dewey', 'Ploy', 'Vogelsang', 'Harvitz', 'Gadrulfi', 'Waldetar', 'Gebrail',
  'Girgis', 'Aïeul', 'Yusef', 'Hanne', 'Satin', 'Roony', 'Kholsky', 'Ferrante',
  'Knoop', 'Wren', 'Geronimo', 'Mixolydian', 'Teflon', 'Dahoud', 'Cesare', 'Hedwig',
  // The Crying of Lot 49 (1966)
  'Oedipa', 'Mucho', 'Maas', 'Metzger', 'Inverarity', 'Pierce', 'Hilarius',
  'Roseman', 'Koteks', 'Nefastis', 'Bortz', 'Thoth', 'Arrabal', 'Zapf', 'Funch',
  'Wharfinger', 'Niccolò', 'Gennaro', 'Ercole', 'Angelo', 'Pasquale', 'Pinguid',
  'Tremaine', 'Blamm', 'Hinckart', 'Jaguar', 'Blobb', 'Igor',
  // Gravity's Rainbow (1973)
  'Prentice', 'Enzian', 'Blicero', 'Gottfried', 'Pointsman', 'Swanlake', 'Tantivy',
  'Bloat', 'Osbie', 'Scorpia', 'Mossmoon', 'Gwenhidwy', 'Spectro', 'Jamf', 'Bland',
  'Leni', 'Ilse', 'Bianca', 'Greta', 'Margherita', 'Erdmann', 'Thanatz', 'Springer',
  'Gerhardt', 'Närrisch', 'Gnahb', 'Otto', 'Trudi', 'Magda', 'Quoad', 'Darlene',
  'Byron', 'Ludwig', 'Ursula', 'Squalidozzi', 'Belaustegui', 'Graciela', 'Felipe',
  'Dzabajev', 'Galina', 'Luba', 'Vaslav', 'Ripov', 'Wimpe', 'Eventyr', 'Sachsa',
  'Nora', 'Groast', 'Rollo', 'Trefoil', 'Rózsavölgyi', 'Géza', 'Treacle',
  'Throwster', 'Silvernail', 'Webley', 'Chilkes', 'Grigori', 'Porkyevitch',
  'Muffage', 'Borgesius', 'Scammony', 'Dodson-Truck', 'Achtfaden', 'Fahringer',
  'Schnorp', 'Ombindi', 'Orukambe', 'Krypton', 'Wivern', 'Gobbitch', 'Waxwing',
  'Blodgett', 'Perlimpinpin', 'Bounce', 'Morituri', 'Procalowska', 'Stefania',
  'Sprue', 'Fibel', 'Schlabone', 'Gustav', 'Omnopon', 'Rocketman', 'Plechazunga',
  'Pensiero', 'Zhlubb', 'Scuffling', 'Schlepzig', 'Gloaming', 'Grunton', 'Osmo',
  'Throsp', 'Spontoon', 'Crutchfield', 'Whappo', 'Feldspath', 'Schweitar',
  'Semyavin', 'Haftung', 'Perdoo', 'Schleim', 'Tyrone', 'Nalline', 'Broderick',
  'Takeshi', 'Ichizo', 'Kenosho', 'Zwitter', 'Coreen', 'Frieda',
  // Slow Learner (stories, 1959-64)
  'Levine', 'Rizzo', 'Picnic', 'Flange', 'Squarcione', 'Rocco', 'Bolingbroke',
  'Nerissa', 'Hyacinth', 'Meatball', 'Mulligan', 'Callisto', 'Aubade', 'Krinkles',
  'Sandor', 'Rojas', 'Grover', 'Snodd', 'Étienne', 'Cherdlu', 'Dufay', 'McAfee',
  'Santora',
  // Vineland (1990)
  'Zoyd', 'Wheeler', 'Brock', 'Vond', 'Chastain', 'Fumimota', 'Hector', 'Zuñiga',
  'Flash', 'Sasha', 'Hub', 'Atman', 'Rex', 'Snuvvle', 'Ditzah', 'Zipi', 'Pisk',
  'Mirage', 'Ché', 'Isaiah', 'Wayvone', 'Gelsomina', 'Vato', 'Dulang', 'Rochelle',
  'Inoshiro', 'Ibble', 'Elmhurst', 'Moonpie', 'Blodwen', 'Eula', 'Traverse',
  'Sledge', 'Poteet', 'Triggerman', 'Liftoff', 'Minoru', 'Elasmo', 'Bopp', 'Desmond',
  'Wawazume', 'Elvissa',
  // Mason & Dixon (1997)
  'Mason', 'Dixon', 'Wicks', 'LeSpark', 'Tenebrae', 'Pitt', 'Pliny', 'Ethelmer',
  'DePugh', 'Lomax', 'Ives', 'Euphrenia', 'Rebekah', 'Vroom', 'Austra', 'Bonk',
  'Fender-Belly', 'Fang', 'Zhang', 'Zarpazo', 'Armand', 'Allègre', 'Dimdown', 'Voam',
  'Haligast', 'Redzinger', 'Luise', 'Mitzi', 'Stig', 'Eggslap', 'Zepho', 'Shelby',
  'Darby', 'Cope', 'Knockwood', 'Lepton', 'Oafery', 'Volcanoe', 'Tox', 'Edgewise',
  'Swivett', 'Whike', 'Everybeet', 'Gershom', 'Florinda', 'Mournival', 'Hepsie',
  // Against the Day (2006)
  'Webb', 'Reef', 'Mayva', 'Dally', 'Kindred', 'Sloat', 'Fresno', 'Rideout', 'Erlys',
  'Zombini', 'Bria', 'Basnight', 'Privett', 'Randolph', 'Lindsay', 'Chick', 'Pugnax',
  'Vanderjuice', 'Heino', 'Renfrew', 'Foley', 'Colfax', 'Cragmont', 'Edwarda',
  'Dittany', 'Ruperta', 'Penhallow', 'Swome', 'Nookshaft', 'Auberon', 'Latewood',
  'Quassel', 'Günther', 'Ratty', 'McHugh', 'Bevis', 'Moistleigh', 'Theign', 'Vlado',
  'Clissan', 'Danilo', 'Ljubica', 'Provenance', 'Estrella', 'Linnet', 'Ewball',
  'Oust', 'Espinero', 'Ponghill', 'Ellmore', 'Roswell', 'Zoot', 'Meatman', 'Thorn',
  'Loafsley', 'Boilster', 'Eskimoff', 'Crouchmas', 'Replevin', 'Khäutsch',
  'Tancredi', 'Spongiatosta', 'Naunt', 'Umeki', 'Tsurigane', 'Policarpe', 'Woevre',
  'Tubsmith', 'Lafrisée', 'Mulciber', 'Toadflax', 'Ipsow', 'McAdoo', 'Chevrolette',
  'Poundstock', 'Prance', 'Overlunch', 'Dingkopf', 'Flannelette', 'Cheesely',
  'Kieselguhr', 'Gatlin', 'Throyle', 'Blope', 'Gaspereaux', 'Wagwheel', 'Quethlock',
  'Pino', 'McDivott', 'McVeety', 'Breedlove', 'Vamplet', 'Drulov', 'Addle',
  'Mouffette', 'Mushtaq', 'Mar-Fuad',
  // Inherent Vice (2009)
  'Doc', 'Shasta', 'Hepworth', 'Bjornsen', 'Sauncho', 'Smilax', 'Amethyst', 'Coy',
  'Denis', 'Tariq', 'Khalil', 'Charlock', 'Clancy', 'Sloane', 'Riggs', 'Warbling',
  'Luz', 'Puck', 'Beaverton', 'Einar', 'Prussia', 'Crocker', 'Fenway', 'Japonica',
  'Blatnoyd', 'Petunia', 'Leeway', 'Xandra', 'Tito', 'Stavrou', 'Jade', 'Bambi',
  'Trillium', 'Fortnight', 'Kimball', 'Borderline', 'Flatweed', 'Spike', 'Fritz',
  'Drybeam', 'Sparky', 'Vehi', 'Fairfield', 'Velveeta', 'Motella', 'Lourdes',
  'Farley', 'Oof', 'Boris', 'Spivey', 'Tweedle', 'Tubeside', 'Threeply', 'Reet',
  'Elmina', 'Gilroy', 'Indelicato', 'Stodger', 'Frothingham', 'Smedley', 'Dubonnet',
  'Quight',
  // Bleeding Edge (2013)
  'Tarnow', 'Loeffler', 'Horst', 'Ziggy', 'Otis', 'Tallis', 'Kelleher', 'Despard',
  'Reg', 'Outfield', 'McElmo', 'Vyrva', 'Windust', 'Xiomara', 'Czornak', 'Conkling',
  'Speedwell', 'Rocky', 'Slagiatt', 'Cornelia', 'Dashkov', 'Misha', 'Grisha',
  'Driscoll', 'Padgett', 'Boïngueaux', 'Lester', 'Traipse', 'Daytona', 'Lorrain',
  'Vip', 'Epperdew', 'Phipps', 'Naftali', 'Deschler', 'Chazz', 'Larday', 'Carmine',
  'Nozzoli', 'Platt', 'Cubitts', 'Cassidy',
  // Shadow Ticket (2025)
  'Hicks', 'McTaggart', 'Airmont', 'Randazzo', 'Wingdale', 'Skeet', 'Crosstown',
] as const;

/** The regular a bot's id draws: the same id, the same name, at every restart of its room. */
export function regularFor(id: string, taken: ReadonlySet<string> = new Set()): string {
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  const n = PYNCHON_NAMES.length;
  let at = (h >>> 0) % n;
  // Two bots at one table are never the same regular: the next free name along.
  for (let tries = 0; tries < n && taken.has(PYNCHON_NAMES[at]!); tries++) at = (at + 1) % n;
  return PYNCHON_NAMES[at]!;
}
