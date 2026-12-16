import type {
  CommsMessage,
  GadgetId,
  GadgetSlotState,
  PlayableHeroId,
  SkillId,
  StoryChapterId,
  SuitId,
} from './types';

export interface PlayableHeroMetadata {
  id: PlayableHeroId;
  name: string;
  alias: string;
  portraitUrl: string;
  accentHex: string;
  traversalHint: string;
  specialName: string;
  ultimateName: string;
  baseMaxHp: number;
}

export const HERO_CATALOG: PlayableHeroMetadata[] = [
  {
    id: 'spiderman',
    name: 'SPIDER-MAN',
    alias: 'Peter Parker · Stark Suit',
    portraitUrl: '/images/portraits/spiderman.jpg',
    accentHex: '#ef4444',
    traversalHint: 'RMB/C Web Swing · E Web Zip · Wall-Run',
    specialName: 'Web Gadgets',
    ultimateName: 'Suit Power',
    baseMaxHp: 100,
  },
  {
    id: 'hulk',
    name: 'THE HULK',
    alias: 'Bruce Banner · Gamma Titan',
    portraitUrl: '/images/portraits/hulk.jpg',
    accentHex: '#22c55e',
    traversalHint: 'SPACE / RMB Super-Leap · Seismic Smash',
    specialName: 'Thunderclap',
    ultimateName: 'Gamma Rage Roar',
    baseMaxHp: 220,
  },
  {
    id: 'hulkbuster',
    name: 'HULKBUSTER',
    alias: 'Tony Stark · Mark 44 Veronica',
    portraitUrl: '/images/portraits/hulkbuster.jpg',
    accentHex: '#f59e0b',
    traversalHint: 'SPACE Hover · RMB/Shift Jet-Flight',
    specialName: 'Repulsor Blast',
    ultimateName: 'Chest Unibeam',
    baseMaxHp: 260,
  },
];

export function getHeroMeta(id: PlayableHeroId): PlayableHeroMetadata {
  return HERO_CATALOG.find((h) => h.id === id) ?? HERO_CATALOG[0];
}

export interface GadgetMetadata {
  id: GadgetId;
  keyNum: number;
  name: string;
  shortName: string;
  description: string;
  accentHex: string;
  baseMaxAmmo: number;
  rechargeSec: number;
}

export const GADGET_CATALOG: GadgetMetadata[] = [
  {
    id: 'web_shooter',
    keyNum: 1,
    name: 'Web Shooters',
    shortName: 'WEB SHOT',
    description: 'Rapid twin web bolts. Cocoons enemies or sticks them to walls.',
    accentHex: '#e2e8f0',
    baseMaxAmmo: 8,
    rechargeSec: 2.0,
  },
  {
    id: 'impact_web',
    keyNum: 2,
    name: 'Impact Web',
    shortName: 'IMPACT',
    description: 'High-pressure web cannon that blasts targets backward and wall-pins on contact.',
    accentHex: '#38bdf8',
    baseMaxAmmo: 4,
    rechargeSec: 4.5,
  },
  {
    id: 'web_bomb',
    keyNum: 3,
    name: 'Web Bomb',
    shortName: 'WEB BOMB',
    description: 'Explosive web canister that snares every hostile within a 9m blast radius.',
    accentHex: '#a78bfa',
    baseMaxAmmo: 3,
    rechargeSec: 6.5,
  },
  {
    id: 'electric_web',
    keyNum: 4,
    name: 'Electric Web',
    shortName: 'TASER WEB',
    description: 'High-voltage taser bolt that shatters shields and chains lightning to nearby foes.',
    accentHex: '#facc15',
    baseMaxAmmo: 4,
    rechargeSec: 5.0,
  },
  {
    id: 'concussive_blast',
    keyNum: 5,
    name: 'Concussive Blast',
    shortName: 'SONIC BLAST',
    description: 'Dual-wrist kinetic shockwave that sends crowds flying and breaks Brute armor.',
    accentHex: '#fb923c',
    baseMaxAmmo: 3,
    rechargeSec: 6.0,
  },
  {
    id: 'spider_drone',
    keyNum: 6,
    name: 'Spider-Drone',
    shortName: 'DRONE',
    description: 'Autonomous hovering arachnid turret that orbits you and suppresses hostiles.',
    accentHex: '#f43f5e',
    baseMaxAmmo: 2,
    rechargeSec: 11.0,
  },
];

export interface SuitMetadata {
  id: SuitId;
  name: string;
  tagline: string;
  powerName: string;
  powerDesc: string;
  unlockLevel: number;
  primaryHex: number;
  secondaryHex: number;
  trimHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  metalness: number;
  roughness: number;
  hasIronArms: boolean;
  swatchCss: string;
}

export const SUIT_CATALOG: SuitMetadata[] = [
  {
    id: 'advanced_scarlet',
    name: 'Stark Enhanced Suit',
    tagline: 'Signature Stark-tech crimson & obsidian tactical weave with responsive shutter lenses.',
    powerName: 'Web Blossom',
    powerDesc: 'Unleashes a 360° hurricane of high-tensile webs, immobilizing all surrounding foes.',
    unlockLevel: 1,
    primaryHex: 0xd11926,
    secondaryHex: 0x142748,
    trimHex: 0xf1f5f9,
    emissiveHex: 0xeef6ff,
    emissiveIntensity: 0.12,
    metalness: 0.22,
    roughness: 0.38,
    hasIronArms: false,
    swatchCss: 'linear-gradient(135deg, #dc2626 0%, #172554 65%, #f8fafc 100%)',
  },
  {
    id: 'stealth_noir',
    name: 'Symbiote Black Suit',
    tagline: 'Living alien obsidian symbiote armor with razor-sharp enhanced strike speed.',
    powerName: 'Symbiote Surge',
    powerDesc: 'Unleashes black-suit rage for 7s: +75% critical melee damage & dodge slow-mo.',
    unlockLevel: 1,
    primaryHex: 0x161b26,
    secondaryHex: 0x0b0f17,
    trimHex: 0x38bdf8,
    emissiveHex: 0xe2e8f0,
    emissiveIntensity: 0.12,
    metalness: 0.45,
    roughness: 0.2,
    hasIronArms: false,
    swatchCss: 'linear-gradient(135deg, #090d16 0%, #1e293b 65%, #e2e8f0 100%)',
  },
  {
    id: 'iron_arachnid',
    name: 'Iron Spider Suit',
    tagline: 'Nano-titanium crimson & gold exo-suit armed with 4 articulated golden spider-arms.',
    powerName: 'Iron Arms Fury',
    powerDesc: 'Overcharges mechanical pincers for 8s: massive AoE shockwave & armored damage reduction.',
    unlockLevel: 2,
    primaryHex: 0xb91c1c,
    secondaryHex: 0x1e293b,
    trimHex: 0xf59e0b,
    emissiveHex: 0x38bdf8,
    emissiveIntensity: 0.15,
    metalness: 0.82,
    roughness: 0.2,
    hasIronArms: true,
    swatchCss: 'linear-gradient(135deg, #991b1b 0%, #f59e0b 65%, #38bdf8 100%)',
  },
];

// Preserve the separate supplied Advanced Suit alongside the original Stark rig.
SUIT_CATALOG.push({
  ...SUIT_CATALOG[0],
  id: 'advanced_suit',
  name: 'Advanced Suit',
  tagline: 'Separate supplied Advanced Suit model with its original PBR textures.',
});

SUIT_CATALOG.push({ ...SUIT_CATALOG[0], id:'brand_new_day', name:'Brand New Day Suit', tagline:'Uploaded Brand New Day model. Uses Web Blossom.', emissiveIntensity:0 });
SUIT_CATALOG.push({ ...SUIT_CATALOG[0], id:'official_spider', name:'Official Spider-Man Suit', tagline:'Uploaded SpiderManOfficial model. Uses Web Blossom.', emissiveIntensity:0 });
SUIT_CATALOG.push({ ...SUIT_CATALOG[0], id:'friendly_neighborhood', name:'Friendly Neighborhood Suit', tagline:'Seven-tile web pattern and silver lenses. Uses Web Blossom.', emissiveIntensity:0 });

SUIT_CATALOG.push({ ...SUIT_CATALOG[0], id:'brand_new_day_mff', name:'Brand New Day · Future Fight', tagline:'New supplied Future Fight suit. Uses Web Blossom.', emissiveIntensity:0 });
SUIT_CATALOG.push({ ...SUIT_CATALOG[0], id:'spider_man_mcu', name:'Spider-Man · MCU', tagline:'New supplied MCU suit. Uses Web Blossom.', emissiveIntensity:0 });
SUIT_CATALOG.push({
  ...SUIT_CATALOG[0],
  id: 'ps4_advanced',
  name: 'Spider-Man PS4 · Advanced',
  tagline: 'White-spider Advanced Suit with carbon gauntlets and shutter lenses. Uses Web Blossom.',
  swatchCss: 'linear-gradient(135deg, #e11d48 0%, #1d4ed8 55%, #f8fafc 100%)',
  emissiveIntensity: 0,
});

export interface SkillMetadata {
  id: SkillId;
  name: string;
  category: 'traversal' | 'combat' | 'gadgets';
  cost: number;
  description: string;
}

export const SKILL_CATALOG: SkillMetadata[] = [
  {
    id: 'velocity_webs',
    name: 'Velocity Webs',
    category: 'traversal',
    cost: 1,
    description: '+18% web-swing boost speed and tighter aerial momentum.',
  },
  {
    id: 'impact_mastery',
    name: 'Impact Mastery',
    category: 'combat',
    cost: 1,
    description: '+25% melee combo, uppercut, ground slam, and finisher damage.',
  },
  {
    id: 'expanded_cells',
    name: 'Expanded Fluid Cells',
    category: 'gadgets',
    cost: 1,
    description: '+2 maximum ammo across all 6 gadgets and 25% faster auto-recharge.',
  },
  {
    id: 'titanium_weave',
    name: 'Titanium Weave',
    category: 'combat',
    cost: 1,
    description: '+40 Maximum Vitality and +20% damage mitigation.',
  },
  {
    id: 'arc_capacitor',
    name: 'Arc Capacitor',
    category: 'gadgets',
    cost: 1,
    description: 'Electric Web chains to +2 extra targets and stuns bosses 35% faster.',
  },
  {
    id: 'focus_surge',
    name: 'Focus Surge',
    category: 'traversal',
    cost: 1,
    description: '+35% Focus & Suit Power charge rate from combos, dodges, and air tricks.',
  },
];

export interface StoryChapterInfo {
  id: StoryChapterId;
  code: string;
  title: string;
  subtitle: string;
  district: string;
  objectiveSummary: string;
  xpReward: number;
}

export const STORY_CHAPTERS: StoryChapterInfo[] = [
  {
    id: 1,
    code: 'CHAPTER 01',
    title: 'Midnight Syndicate',
    subtitle: 'Grand Avenue Armored Convoy',
    district: 'Grand Ave & Central St',
    objectiveSummary: 'Intercept armed Syndicate Gangsters and an Armored Brute hijacking an Oscorp bio-convoy.',
    xpReward: 450,
  },
  {
    id: 2,
    code: 'CHAPTER 02',
    title: 'Sky Predator',
    subtitle: 'Boss Battle: VULTURE (Adrian Toomes)',
    district: 'Midtown Helipad & Skyline',
    objectiveSummary: 'Take down Adrian Toomes (Vulture) as he swoops across Midtown with his Chitauri wing harness.',
    xpReward: 700,
  },
  {
    id: 3,
    code: 'CHAPTER 03',
    title: 'Unstoppable Force',
    subtitle: 'Boss Battle: RHINO (Aleksei Sytsevich)',
    district: 'Midtown Park Plaza',
    objectiveSummary: 'Halt Rhino’s armored rampage through Midtown Park using dodges, Electric Webs, and thrown crates.',
    xpReward: 900,
  },
  {
    id: 4,
    code: 'CHAPTER 04',
    title: 'Harbor Siege',
    subtitle: 'South Waterfront Hostage Stronghold',
    district: 'South Waterfront Promenade',
    objectiveSummary: 'Breach the fortified harbor docks and rescue all 3 civilians from Containment Brutes & Gangsters.',
    xpReward: 750,
  },
  {
    id: 5,
    code: 'CHAPTER 05',
    title: 'Symbiote Overlord',
    subtitle: 'Boss Battle: VENOM (Eddie Brock)',
    district: 'Harbor Monument Plaza',
    objectiveSummary: 'Face Venom in a 3-phase cinematic showdown before the symbiote consumes Manhattan!',
    xpReward: 1500,
  },
  {
    id: 6,
    code: 'CHAPTER 06',
    title: 'Latverian Reign',
    subtitle: 'Boss Battles: HULK & DR. DOOM',
    district: 'Avengers Tower · Midtown Plaza',
    objectiveSummary: 'Deploy Hulkbuster against the mind-controlled Hulk, then join forces to defeat Doctor Doom.',
    xpReward: 2500,
  },
];

STORY_CHAPTERS.push({id:7,code:'CHAPTER 07',title:'The Omega War',subtitle:'Darkseid · Apokolips invasion',district:'Midtown · Boom Tube breach',objectiveSummary:'Evacuate civilians, sever the Omega network and defeat Darkseid before the breach consumes Manhattan.',xpReward:3000});
STORY_CHAPTERS.push({id:8,code:'CHAPTER 08',title:'Gamma Reckoning',subtitle:'Boss Battle: ABOMINATION (Emil Blonsky)',district:'Midtown Bio-Vault & Plaza',objectiveSummary:'Contain the escaped bio-vault gamma monster Emil Blonsky (Abomination) in the three-phase Manhattan finale!',xpReward:3500});

export const STORY_COMMS: Record<string, CommsMessage[]> = {
 chapter8_intro:[{id:'c8_1',speaker:'TONY STARK',role:'STARK BIO-INTEL',portrait:'tony',text:'Darkseid’s Boom Tube quake cracked Oscorp’s deep gamma vault. Emil Blonsky—Abomination—just tore into Midtown!',duration:7},{id:'c8_2',speaker:'ABOMINATION',role:'EMIL BLONSKY · GAMMA TITAN',portrait:'abomination',text:'You caged a monster beneath steel and glass! Now Manhattan burns in gamma fire!',duration:6.5}],
 chapter7_intro:[{id:'c7_1',speaker:'MJ WATSON',role:'FIELD SUPPORT',portrait:'maya',text:'Doom is defeated, but his reactor opened a dimensional breach. Something is coming through. Get civilians out and trace the energy network.',duration:9}],
  chapter6_hulk: [{ id: 'c6_gamma', speaker: 'CAPT. YURI WATANABE', role: 'NYPD', portrait: 'captain', text: 'Doom has turned Banner against us. Stark is deploying Hulkbuster. Keep the fight away from civilians, break the gamma control, and bring Banner back.', duration: 8 }],
  chapter1_start: [
    {
      id: 'c1_1',
      speaker: 'CAPT. YURI WATANABE',
      role: 'NYPD · MIDTOWN PRECINCT',
      portrait: 'captain',
      text: 'Spider-Man, Raft escapees just hit an Oscorp transport on Grand Ave. Heavily armed gangsters and a Containment Brute!',
      duration: 5.5,
    },
    {
      id: 'c1_2',
      speaker: 'SPIDER-MAN',
      role: 'PETER PARKER · STARK SUIT',
      portrait: 'hero',
      text: 'I’m already swinging north! Good thing I loaded all 6 web-gadgets—hold Tab or press 1–6 to swap mid-flight.',
      duration: 5.0,
    },
  ],
  chapter2_start: [
    {
      id: 'c2_1',
      speaker: 'VULTURE',
      role: 'ADRIAN TOOMES · AERIAL HARNESS',
      portrait: 'vulture',
      text: 'Look up, little spider! The sky over Midtown belongs to me—and your Stark toys won’t save you this time!',
      duration: 5.4,
    },
    {
      id: 'c2_2',
      speaker: 'MJ WATSON',
      role: 'COMMS · INVESTIGATIVE LINK',
      portrait: 'maya',
      text: 'Peter, Vulture’s harness draws power from his turbine core! Tag him with Electric Webs [4] or Impact Webs [2] to ground him!',
      duration: 5.5,
    },
  ],
  chapter3_intro: [
    {
      id: 'c3_1',
      speaker: 'RHINO',
      role: 'ALEKSEI SYTSEVICH · MECH-SUIT',
      portrait: 'rhino',
      text: 'SPIDER!! You put Aleksei in the Raft—now I smash you and this whole park into dust!',
      duration: 5.6,
    },
    {
      id: 'c3_2',
      speaker: 'MJ WATSON',
      role: 'COMMS · INVESTIGATIVE LINK',
      portrait: 'maya',
      text: 'Rhino’s plating is too thick for light punches—dodge his charges, web-bind him, or hurl Energy Crates [Q] to stagger him!',
      duration: 5.5,
    },
  ],
  chapter4_start: [
    {
      id: 'c4_1',
      speaker: 'CAPT. YURI WATANABE',
      role: 'NYPD · MIDTOWN PRECINCT',
      portrait: 'captain',
      text: 'Rhino’s in custody, Spider-Man, but the syndicate took three harbor workers hostage on the South Waterfront!',
      duration: 5.5,
    },
    {
      id: 'c4_2',
      speaker: 'SPIDER-MAN',
      role: 'PETER PARKER · STARK SUIT',
      portrait: 'hero',
      text: 'Swinging south now. Deploying Spider-Drones and Web Bombs—nobody gets hurt on my watch.',
      duration: 4.8,
    },
  ],
  chapter5_intro: [
    {
      id: 'c5_1',
      speaker: 'VENOM',
      role: 'EDDIE BROCK · SYMBIOTE OVERLORD',
      portrait: 'venom',
      text: 'WE ARE VENOM!! We broke Vulture and Rhino out just to bring you here, Parker. Tonight Harbor Plaza becomes your grave!',
      duration: 6.0,
    },
    {
      id: 'c5_2',
      speaker: 'MJ WATSON',
      role: 'COMMS · INVESTIGATIVE LINK',
      portrait: 'maya',
      text: 'Peter, watch his symbiote tendril slams! Use Concussive Blasts [5], Electric Webs [4], and your Suit Power [V] to break his guard!',
      duration: 5.8,
    },
  ],
  chapter6_intro: [
    {
      id: 'c6_1',
      speaker: 'DR. DOOM',
      role: 'VICTOR VON DOOM · SOVEREIGN OF LATVERIA',
      portrait: 'doom',
      text: 'Kneel, insects! Your towers of glass mean nothing before science and sorcery perfected. Manhattan belongs to DOOM!',
      duration: 6.2,
    },
    {
      id: 'c6_2',
      speaker: 'HULKBUSTER (TONY STARK)',
      role: 'MARK 44 VERONICA · AVENGERS COMMS',
      portrait: 'hulkbuster',
      text: 'Kid, I brought heavy metal and the Big Guy! Press [H] anytime to tag in Hulk or Hulkbuster and shatter Doom’s emerald shield!',
      duration: 6.0,
    },
  ],
  victory_epilogue: [
    {
      id: 'vic_1',
      speaker: 'CAPT. YURI WATANABE',
      role: 'NYPD · MIDTOWN PRECINCT',
      portrait: 'captain',
      text: 'Vulture, Rhino, Venom, Doctor Doom, Darkseid, and Abomination have all been stopped! Manhattan stands victorious tonight!',
      duration: 5.8,
    },
  ],
};

export function createInitialGadgetSlots(hasExpandedCells = false): Record<GadgetId, GadgetSlotState> {
  const bonus = hasExpandedCells ? 2 : 0;
  const speedMult = hasExpandedCells ? 0.75 : 1.0;
  const slots = {} as Record<GadgetId, GadgetSlotState>;
  for (const g of GADGET_CATALOG) {
    slots[g.id] = {
      id: g.id,
      ammo: g.baseMaxAmmo + bonus,
      maxAmmo: g.baseMaxAmmo + bonus,
      rechargeTimer: 0,
      rechargeDuration: g.rechargeSec * speedMult,
    };
  }
  return slots;
}

export function getLevelFromXp(xp: number): { level: number; currentXp: number; nextLevelXp: number } {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  let needed = 400;
  while (remaining >= needed && level < 20) {
    remaining -= needed;
    level += 1;
    needed = Math.round(needed * 1.35);
  }
  return { level, currentXp: remaining, nextLevelXp: needed };
}

export function getSuitMeta(suitId: SuitId): SuitMetadata {
  return SUIT_CATALOG.find((s) => s.id === suitId) ?? SUIT_CATALOG[0];
}

export function getGadgetMeta(gadgetId: GadgetId): GadgetMetadata {
  return GADGET_CATALOG.find((g) => g.id === gadgetId) ?? GADGET_CATALOG[0];
}

export function getChapterInfo(chapterId: StoryChapterId): StoryChapterInfo {
  return STORY_CHAPTERS.find((c) => c.id === chapterId) ?? STORY_CHAPTERS[0];
}
