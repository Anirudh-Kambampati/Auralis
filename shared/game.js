// Rules and house layout shared by server and client.

export const ROOM_W = 10;
export const ROOM_H = 8;
// The house is a square grid that grows with it: 1 room = 1x1, 2-4 = 2x2, 5-9 = 3x3, and so on.
export const colsFor = (n) => Math.max(1, Math.ceil(Math.sqrt(n)));
export const WALL_H = 2; // back wall is two tiles tall so windows and wallpaper have room

// colors: which palette the owner can recolour the item with for free ('pastel' or 'wood').
// act: what a character does on top of it. use: what they do standing in front of it. pet: what a pet does at it. table: a study desk. chair: a desk chair.
// top: small things (drinks, pet toys) that can stand on tables and rugs; they only collide with each other.
export const ITEMS = {
  // ---- cozy / seating ----
  beanbag: { name: 'Beanbag', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  giantBeanbag: { name: 'Giant beanbag', w: 2, h: 1, price: 40, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  pouf: { name: 'Pouf', w: 1, h: 1, price: 14, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  floorCushion: { name: 'Floor cushion', w: 1, h: 1, price: 11, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  ottoman: { name: 'Ottoman', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  stumpSeat: { name: 'Tree stump', w: 1, h: 1, price: 11, solid: true, act: 'sit', shelf: 'cozy' },
  chair: { name: 'Chair', w: 1, h: 1, price: 10, solid: true, colors: 'pastel', act: 'sit', chair: true, shelf: 'cozy' },
  diningChair: { name: 'Dining chair', w: 1, h: 1, price: 19, solid: true, colors: 'wood', act: 'sit', shelf: 'cozy' },
  barStool: { name: 'Bar stool', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  officeChair: { name: 'Office chair', w: 1, h: 1, price: 30, solid: true, colors: 'pastel', act: 'sit', chair: true, shelf: 'cozy' },
  gamingChair: { name: 'Gaming chair', w: 1, h: 1, price: 55, solid: true, colors: 'pastel', act: 'sit', chair: true, shelf: 'cozy' },
  saucerChair: { name: 'Saucer chair', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  clubChair: { name: 'Club chair', w: 1, h: 1, price: 45, solid: true, colors: 'wood', act: 'sit', shelf: 'cozy' },
  armchair: { name: 'Armchair', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', act: 'sit', looks: ['Classic', 'Wingback', 'Egg chair'], shelf: 'cozy' },
  rockingChair: { name: 'Rocking chair', w: 1, h: 1, price: 30, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  swingChair: { name: 'Hanging egg chair', w: 1, h: 1, price: 65, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  loveseat: { name: 'Loveseat', w: 2, h: 1, price: 40, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  sofa: { name: 'Sofa', w: 3, h: 1, price: 55, solid: true, colors: 'pastel', act: 'sit', looks: ['Classic', 'Modern', 'Chesterfield'], shelf: 'cozy' },
  sectional: { name: 'Corner sofa', w: 3, h: 1, price: 70, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  chaise: { name: 'Chaise lounge', w: 2, h: 1, price: 55, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  bench: { name: 'Garden bench', w: 2, h: 1, price: 25, solid: true, colors: 'wood', act: 'sit', shelf: 'cozy' },
  hammock: { name: 'Hammock', w: 3, h: 1, price: 50, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  throne: { name: 'Royal throne', w: 1, h: 1, price: 120, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },
  sleigh: { name: 'Sleigh', w: 2, h: 1, price: 115, solid: true, colors: 'pastel', act: 'sit', shelf: 'cozy' },

  // ---- bedroom ----
  bed: { name: 'Bed', w: 2, h: 3, price: 45, solid: true, colors: 'pastel', act: 'sleep', looks: ['Classic', 'Canopy', 'Futon', 'Four-poster', 'Brass frame', 'Buttoned four-poster'], shelf: 'bedroom' },
  singleBed: { name: 'Single bed', w: 1, h: 2, price: 35, solid: true, colors: 'pastel', act: 'sleep', shelf: 'bedroom' },
  bunkBed: { name: 'Bunk bed', w: 3, h: 1, price: 90, solid: true, colors: 'pastel', looks: ['Wood', 'White'], act: 'sleep', shelf: 'bedroom' }, // drawn from the side: two beds stacked
  daybed: { name: 'Daybed', w: 2, h: 1, price: 55, solid: true, colors: 'pastel', act: 'sleep', shelf: 'bedroom' },
  cloudBed: { name: 'Cloud bed', w: 2, h: 2, price: 105, solid: true, colors: 'pastel', act: 'sleep', shelf: 'bedroom' },
  nightstand: { name: 'Nightstand', w: 1, h: 1, price: 19, solid: true, colors: 'wood', use: 'read', shelf: 'bedroom' },
  bedsideLamp: { name: 'Bedside lamp', w: 1, h: 1, price: 9, solid: false, top: true, colors: 'pastel', shelf: 'bedroom' },
  alarmClock: { name: 'Alarm clock', w: 1, h: 1, price: 6, solid: false, top: true, colors: 'pastel', shelf: 'bedroom' },
  dresser: { name: 'Dresser', w: 2, h: 1, price: 45, solid: true, colors: 'wood', looks: ['Classic', 'Mid-century', 'Sideboard'], use: 'dress', shelf: 'bedroom' },
  tallDrawers: { name: 'Tall drawers', w: 1, h: 1, price: 40, solid: true, colors: 'wood', use: 'dress', shelf: 'bedroom' },
  wardrobe: { name: 'Wardrobe', w: 2, h: 1, price: 60, solid: true, colors: 'wood', looks: ['Classic', 'Mirrored', 'Sliding', 'Armoire', 'Linen press'], use: 'dress', shelf: 'bedroom' },
  clothesRack: { name: 'Clothes rack', w: 2, h: 1, price: 40, solid: true, use: 'dress', shelf: 'bedroom' },
  shoeRack: { name: 'Shoe rack', w: 2, h: 1, price: 25, solid: true, colors: 'wood', use: 'dress', shelf: 'bedroom' },
  hamper: { name: 'Laundry hamper', w: 1, h: 1, price: 14, solid: true, use: 'dress', shelf: 'bedroom' },
  blanketLadder: { name: 'Blanket ladder', w: 1, h: 1, price: 19, solid: true, colors: 'pastel', use: 'dress', shelf: 'bedroom' },
  dressingScreen: { name: 'Dressing screen', w: 2, h: 1, price: 45, solid: true, colors: 'pastel', use: 'dress', shelf: 'bedroom' },
  vanity: { name: 'Vanity', w: 1, h: 1, price: 40, solid: true, colors: 'wood', use: 'primp', shelf: 'bedroom' },
  makeupTable: { name: 'Makeup table', w: 2, h: 1, price: 55, solid: true, colors: 'wood', use: 'primp', shelf: 'bedroom' },
  jewelryBox: { name: 'Jewelry box', w: 1, h: 1, price: 11, solid: false, top: true, colors: 'pastel', shelf: 'bedroom' },
  toyChest: { name: 'Toy chest', w: 2, h: 1, price: 30, solid: true, colors: 'pastel', use: 'admire', shelf: 'bedroom' },
  mirror: { name: 'Mirror', w: 1, h: 1, price: 40, solid: true, colors: 'wood', use: 'primp', shelf: 'bedroom' },

  // ---- living room ----
  tv: { name: 'TV stand', w: 2, h: 1, price: 90, solid: true, colors: 'wood', looks: ['Classic', 'Modern', 'Entertainment center'], use: 'game', shelf: 'living' },
  retroTV: { name: 'Retro TV', w: 1, h: 1, price: 70, solid: true, colors: 'wood', use: 'game', shelf: 'living' },
  mediaConsole: { name: 'Media console', w: 2, h: 1, price: 55, solid: true, colors: 'wood', use: 'game', shelf: 'living' },
  projector: { name: 'Projector', w: 1, h: 1, price: 35, solid: false, top: true, shelf: 'living' },
  projectorScreen: { name: 'Projector screen', w: 3, h: 1, price: 150, solid: true, colors: 'pastel', shelf: 'living' },
  fireplace: { name: 'Fireplace', w: 2, h: 1, price: 120, solid: true, use: 'warm', shelf: 'living' },
  radiator: { name: 'Radiator', w: 2, h: 1, price: 25, solid: true, use: 'warm', shelf: 'living' },
  heater: { name: 'Space heater', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', use: 'warm', shelf: 'living' },
  aircon: { name: 'Air conditioner', w: 2, h: 1, price: 210, solid: false, wall: true, colors: 'pastel', use: 'admire', shelf: 'living' },
  airPurifier: { name: 'Air purifier', w: 1, h: 1, price: 30, solid: true, use: 'cool', shelf: 'living' },
  standingFan: { name: 'Standing fan', w: 1, h: 1, price: 25, solid: true, use: 'cool', shelf: 'living' },
  coffeeTable: { name: 'Coffee table', w: 2, h: 1, price: 30, solid: true, colors: 'wood', looks: ['Wood', 'Glass', 'Round'], use: 'tea', shelf: 'living' },
  consoleTable: { name: 'Console table', w: 2, h: 1, price: 35, solid: true, colors: 'wood', use: 'tea', shelf: 'living' },
  sideTable: { name: 'Side table', w: 1, h: 1, price: 15, solid: true, colors: 'wood', use: 'tea', shelf: 'living' },
  bookshelf: { name: 'Bookshelf', w: 2, h: 1, price: 30, solid: true, colors: 'wood', looks: ['Classic', 'Ladder', 'Cubbies', 'Glass cabinet', 'Arch'], use: 'read', shelf: 'living' },
  tallBookcase: { name: 'Tall bookcase', w: 1, h: 1, price: 40, solid: true, colors: 'wood', use: 'read', shelf: 'living' },
  magazineRack: { name: 'Magazine rack', w: 1, h: 1, price: 14, solid: true, colors: 'wood', use: 'read', shelf: 'living' },
  recordPlayer: { name: 'Record player', w: 1, h: 1, price: 40, solid: true, colors: 'wood', use: 'dance', shelf: 'living' },
  recordCrate: { name: 'Record crate', w: 1, h: 1, price: 17, solid: true, colors: 'wood', use: 'dance', shelf: 'living' },
  speaker: { name: 'Speaker', w: 1, h: 1, price: 30, solid: true, use: 'dance', shelf: 'living' },
  grandClock: { name: 'Grandfather clock', w: 1, h: 1, price: 70, solid: true, colors: 'wood', use: 'wind', shelf: 'living' },
  arcLamp: { name: 'Arc floor lamp', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', use: 'read', shelf: 'living' },
  candles: { name: 'Candle cluster', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'living' },
  photoFrames: { name: 'Photo frames', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'living' },
  fishBowl: { name: 'Fish bowl', w: 1, h: 1, price: 15, solid: false, top: true, shelf: 'living' },
  aquarium: { name: 'Aquarium', w: 2, h: 1, price: 70, solid: true, use: 'feed', shelf: 'living' },

  // ---- kitchen ----
  counter: { name: 'Kitchen counter', w: 2, h: 1, price: 40, solid: true, colors: 'wood', use: 'cook', shelf: 'kitchen' },
  island: { name: 'Kitchen island', w: 2, h: 1, price: 65, solid: true, colors: 'wood', use: 'cook', shelf: 'kitchen' },
  stove: { name: 'Stove', w: 1, h: 1, price: 55, solid: true, use: 'cook', shelf: 'kitchen' },
  oven: { name: 'Wall oven', w: 1, h: 1, price: 60, solid: true, use: 'cook', shelf: 'kitchen' },
  sink: { name: 'Kitchen sink', w: 1, h: 1, price: 35, solid: true, use: 'wash', shelf: 'kitchen' },
  dishwasher: { name: 'Dishwasher', w: 1, h: 1, price: 45, solid: true, use: 'wash', shelf: 'kitchen' },
  fridge: { name: 'Fridge', w: 1, h: 1, price: 70, solid: true, colors: 'pastel', use: 'snack', shelf: 'kitchen' },
  miniFridge: { name: 'Mini fridge', w: 1, h: 1, price: 40, solid: true, colors: 'pastel', use: 'snack', shelf: 'kitchen' },
  pantry: { name: 'Pantry shelf', w: 1, h: 1, price: 45, solid: true, colors: 'wood', use: 'snack', shelf: 'kitchen' },
  diningTable: { name: 'Dining table', w: 2, h: 1, price: 45, solid: true, colors: 'wood', use: 'tea', shelf: 'kitchen' },
  coffeeMachine: { name: 'Coffee machine', w: 1, h: 1, price: 25, solid: false, top: true, shelf: 'kitchen', use: 'tea' },
  teapot: { name: 'Teapot', w: 1, h: 1, price: 9, solid: false, top: true, colors: 'pastel', shelf: 'kitchen' },
  kettle: { name: 'Kettle', w: 1, h: 1, price: 11, solid: false, top: true, colors: 'pastel', shelf: 'kitchen' },
  toaster: { name: 'Toaster', w: 1, h: 1, price: 14, solid: false, top: true, colors: 'pastel', shelf: 'kitchen' },
  blender: { name: 'Blender', w: 1, h: 1, price: 17, solid: false, top: true, colors: 'pastel', shelf: 'kitchen' },
  riceCooker: { name: 'Rice cooker', w: 1, h: 1, price: 15, solid: false, top: true, shelf: 'kitchen' },
  spiceRack: { name: 'Spice rack', w: 1, h: 1, price: 19, solid: true, colors: 'wood', use: 'cook', shelf: 'kitchen' },
  cookieJar: { name: 'Cookie jar', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'kitchen' },
  microwave: { name: 'Microwave', w: 1, h: 1, price: 25, solid: false, top: true, shelf: 'kitchen' },
  fruitBowl: { name: 'Fruit bowl', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'kitchen' },
  cake: { name: 'Cake', w: 1, h: 1, price: 11, solid: false, top: true, shelf: 'kitchen' },
  wine: { name: 'Wine & glass', w: 1, h: 1, price: 19, solid: false, top: true, use: 'tea', shelf: 'kitchen' },

  // ---- plants ----
  plant: { name: 'Plant', w: 1, h: 1, price: 11, solid: true, colors: 'pastel', looks: ['Leafy', 'Monstera', 'Snake plant'], use: 'water', shelf: 'plants' },
  cactus: { name: 'Cactus', w: 1, h: 1, price: 9, solid: true, use: 'water', shelf: 'plants' },
  succulent: { name: 'Succulent', w: 1, h: 1, price: 6, solid: false, top: true, colors: 'pastel', shelf: 'plants' },
  bonsai: { name: 'Bonsai', w: 1, h: 1, price: 55, solid: true, use: 'water', shelf: 'plants' },
  palm: { name: 'Palm', w: 1, h: 1, price: 30, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  fig: { name: 'Fig tree', w: 1, h: 1, price: 40, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  cherryTree: { name: 'Cherry blossom', w: 1, h: 1, price: 55, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  lemonTree: { name: 'Lemon tree', w: 1, h: 1, price: 45, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  olive: { name: 'Olive tree', w: 1, h: 1, price: 40, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  moneyTree: { name: 'Money tree', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  fern: { name: 'Fern', w: 1, h: 1, price: 14, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  ivy: { name: 'Ivy stand', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  aloe: { name: 'Aloe vera', w: 1, h: 1, price: 11, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  lavender: { name: 'Lavender', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  roses: { name: 'Rose bush', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  orchid: { name: 'Orchid', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  mushrooms: { name: 'Mushroom pot', w: 1, h: 1, price: 14, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  tulips: { name: 'Tulips', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  sunflower: { name: 'Sunflower', w: 1, h: 1, price: 14, solid: true, colors: 'pastel', use: 'water', shelf: 'plants' },
  terrarium: { name: 'Terrarium', w: 1, h: 1, price: 19, solid: false, top: true, shelf: 'plants' },

  // ---- decor ----
  rug: { name: 'Rug', w: 3, h: 2, price: 25, solid: false, colors: 'pastel', looks: ['Hearts', 'Stripes', 'Checks', 'Persian', 'Gingham'], shelf: 'decor' },
  roundRug: { name: 'Round rug', w: 2, h: 2, price: 25, solid: false, colors: 'pastel', shelf: 'decor' },
  ovalRug: { name: 'Oval rug', w: 3, h: 2, price: 25, solid: false, colors: 'pastel', shelf: 'decor' },
  runnerRug: { name: 'Runner rug', w: 1, h: 3, price: 19, solid: false, colors: 'pastel', shelf: 'decor' },
  colourRug: { name: 'Holi splash rug', w: 2, h: 1, price: 15, solid: false, shelf: 'decor' },
  lamp: { name: 'Lamp', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', looks: ['Shade', 'Lava lamp', 'Paper lantern'], use: 'read', shelf: 'decor' },
  globe: { name: 'Globe', w: 1, h: 1, price: 25, solid: true, use: 'read', shelf: 'decor' },
  books: { name: 'Book stack', w: 1, h: 1, price: 8, solid: true, use: 'read', shelf: 'decor' },
  easel: { name: 'Easel', w: 1, h: 1, price: 50, solid: true, use: 'paint', shelf: 'decor' },
  vase: { name: 'Tall vase', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', use: 'admire', shelf: 'decor' },
  bust: { name: 'Marble bust', w: 1, h: 1, price: 45, solid: true, colors: 'pastel', looks: ['Laurel', 'Warrior'], use: 'admire', shelf: 'decor' },
  sculpture: { name: 'Sculpture', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', looks: ['Draped figure', 'Winged Victory', 'Tilted cubes', 'Arch and sphere', 'Infinity loop', 'Twisted ribbon', 'Moon ring'], use: 'admire', shelf: 'decor' },
  fairyJar: { name: 'Fairy-light jar', w: 1, h: 1, price: 11, solid: false, top: true, shelf: 'decor' },
  snowGlobe: { name: 'Snow globe', w: 1, h: 1, price: 14, solid: false, top: true, shelf: 'decor' },
  hourglass: { name: 'Hourglass', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'decor' },
  floorCandle: { name: 'Floor candles', w: 1, h: 1, price: 19, solid: true, use: 'admire', shelf: 'decor' },
  neonHeart: { name: 'Neon heart', w: 1, h: 1, price: 40, solid: true, colors: 'pastel', use: 'admire', shelf: 'decor' },
  discoBall: { name: 'Disco ball', w: 1, h: 1, price: 70, solid: true, use: 'dance', shelf: 'decor' },
  plush: { name: 'Plush bear', w: 1, h: 1, price: 40, solid: false, top: true, colors: 'pastel', use: 'hug', shelf: 'decor' },
  plushHead: { name: 'Plush head', w: 1, h: 1, price: 40, solid: false, top: true, colors: 'pastel', use: 'hug', shelf: 'decor' },
  sharkPlushSmall: { name: 'Small shark plush', w: 1, h: 1, price: 22, solid: false, top: true, colors: 'pastel', use: 'hug', shelf: 'decor' },
  sharkPlush: { name: 'Big shark plush', w: 2, h: 1, price: 45, solid: false, top: true, use: 'hug', shelf: 'decor' },
  bigTeddy: { name: 'Giant teddy', w: 1, h: 1, price: 55, solid: true, colors: 'pastel', use: 'hug', shelf: 'decor' },
  birdcage: { name: 'Birdcage', w: 1, h: 1, price: 40, solid: true, use: 'admire', shelf: 'decor' },
  giftBox: { name: 'Gift box', w: 1, h: 1, price: 8, solid: false, top: true, colors: 'pastel', use: 'admire', shelf: 'decor' },
  deskCalendar: { name: 'Desk calendar', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'decor' },

  // ---- workspace ----
  desk: { name: 'Desk', w: 2, h: 1, price: 0, solid: true, colors: 'wood', table: true, shelf: 'work' },
  workTable: { name: 'Work table', w: 2, h: 1, price: 40, solid: true, colors: 'wood', table: true, shelf: 'work' },
  pcDesk: { name: 'PC desk', w: 2, h: 1, price: 70, solid: true, colors: 'wood', table: true, shelf: 'work' },
  gamingDesk: { name: 'Gaming desk', w: 2, h: 1, price: 90, solid: true, table: true, shelf: 'work' },
  standingDesk: { name: 'Standing desk', w: 2, h: 1, price: 75, solid: true, colors: 'wood', table: true, shelf: 'work' },
  draftingTable: { name: 'Drafting table', w: 2, h: 1, price: 55, solid: true, colors: 'wood', table: true, shelf: 'work' },
  officeChair: { name: 'Office chair', w: 1, h: 1, price: 30, solid: true, colors: 'pastel', act: 'sit', chair: true, shelf: 'work' },
  gamingChair: { name: 'Gaming chair', w: 1, h: 1, price: 55, solid: true, colors: 'pastel', act: 'sit', chair: true, shelf: 'work' },
  filingCabinet: { name: 'Filing cabinet', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', use: 'read', shelf: 'work' },
  whiteboard: { name: 'Whiteboard', w: 2, h: 1, price: 30, solid: true, use: 'read', shelf: 'work' },
  monitor: { name: 'Monitor', w: 1, h: 1, price: 35, solid: false, top: true, shelf: 'work' },
  laptop: { name: 'Laptop', w: 1, h: 1, price: 40, solid: false, top: true, colors: 'pastel', shelf: 'work' },
  printer: { name: 'Printer', w: 1, h: 1, price: 25, solid: false, top: true, shelf: 'work' },
  pencilCup: { name: 'Pencil cup', w: 1, h: 1, price: 4, solid: false, top: true, shelf: 'work' },
  coffee: { name: 'Coffee', w: 1, h: 1, price: 4, solid: false, top: true, use: 'tea', shelf: 'work' },
  energyCan: { name: 'White energy drink', w: 1, h: 1, price: 6, solid: false, top: true, use: 'tea', shelf: 'work' },
  soda: { name: 'Lemon-lime soda', w: 1, h: 1, price: 5, solid: false, top: true, shelf: 'work' },
  bubbleTea: { name: 'Bubble tea', w: 1, h: 1, price: 5, solid: false, top: true, shelf: 'work' },
  orangeJuice: { name: 'Orange juice', w: 1, h: 1, price: 5, solid: false, top: true, shelf: 'work' },

  // ---- fun / hobbies ----
  guitar: { name: 'Guitar', w: 1, h: 1, price: 45, solid: true, looks: ['Acoustic', 'Electric'], use: 'strum', shelf: 'fun' },
  harp: { name: 'Harp', w: 1, h: 1, price: 100, solid: true, use: 'strum', shelf: 'fun' },
  cello: { name: 'Cello', w: 1, h: 1, price: 85, solid: true, use: 'strum', shelf: 'fun' },
  violin: { name: 'Violin stand', w: 1, h: 1, price: 55, solid: true, use: 'strum', shelf: 'fun' },
  piano: { name: 'Piano', w: 2, h: 1, price: 115, solid: true, colors: 'wood', looks: ['Upright', 'Grand'], use: 'music', shelf: 'fun' },
  synth: { name: 'Synth keyboard', w: 2, h: 1, price: 90, solid: true, use: 'music', shelf: 'fun' },
  saxophone: { name: 'Saxophone', w: 1, h: 1, price: 65, solid: true, use: 'music', shelf: 'fun' },
  drumKit: { name: 'Drum kit', w: 2, h: 1, price: 120, solid: true, colors: 'pastel', use: 'drum', shelf: 'fun' },
  djDeck: { name: 'DJ deck', w: 2, h: 1, price: 105, solid: true, use: 'dj', shelf: 'fun' },
  microphone: { name: 'Mic stand', w: 1, h: 1, price: 30, solid: true, use: 'sing', shelf: 'fun' },
  karaoke: { name: 'Karaoke machine', w: 1, h: 1, price: 65, solid: true, colors: 'pastel', looks: ['Classic', 'Retro booth', 'Neon pop', 'Cute pastel'], use: 'sing', shelf: 'fun' },
  sewingTable: { name: 'Sewing table', w: 1, h: 1, price: 60, solid: true, use: 'paint', shelf: 'fun' },
  potteryWheel: { name: 'Pottery wheel', w: 1, h: 1, price: 55, solid: true, use: 'paint', shelf: 'fun' },
  craftTable: { name: 'Craft table', w: 2, h: 1, price: 40, solid: true, colors: 'wood', use: 'paint', shelf: 'fun' },
  loom: { name: 'Weaving loom', w: 2, h: 1, price: 70, solid: true, use: 'paint', shelf: 'fun' },
  typewriter: { name: 'Typewriter', w: 1, h: 1, price: 30, solid: false, top: true, shelf: 'fun' },
  tripod: { name: 'Camera tripod', w: 1, h: 1, price: 45, solid: true, use: 'admire', shelf: 'fun' },
  telescope: { name: 'Telescope', w: 1, h: 1, price: 65, solid: true, colors: 'pastel', use: 'stargaze', shelf: 'fun' },
  recordPlayer: { name: 'Record player', w: 1, h: 1, price: 40, solid: true, colors: 'wood', use: 'dance', shelf: 'fun' },
  aquarium: { name: 'Aquarium', w: 2, h: 1, price: 70, solid: true, use: 'feed', shelf: 'fun' },

  // ---- games ----
  arcade: { name: 'Arcade cabinet', w: 1, h: 1, price: 135, solid: true, colors: 'pastel', use: 'game', shelf: 'games' },
  pinball: { name: 'Pinball machine', w: 1, h: 1, price: 120, solid: true, colors: 'pastel', use: 'game', shelf: 'games' },
  clawMachine: { name: 'Claw machine', w: 1, h: 1, price: 145, solid: true, colors: 'pastel', use: 'game', shelf: 'games' },
  gameConsole: { name: 'Game console', w: 1, h: 1, price: 45, solid: false, top: true, shelf: 'games' },
  retroTV: { name: 'Retro TV', w: 1, h: 1, price: 70, solid: true, colors: 'wood', use: 'game', shelf: 'games' },
  vrHeadset: { name: 'VR headset', w: 1, h: 1, price: 55, solid: false, top: true, shelf: 'games' },
  gamerBeanbag: { name: 'Gamer beanbag', w: 1, h: 1, price: 35, solid: true, act: 'sit', shelf: 'games' },
  chessTable: { name: 'Chess table', w: 1, h: 1, price: 55, solid: true, colors: 'wood', use: 'play', shelf: 'games' },
  puzzleTable: { name: 'Puzzle table', w: 2, h: 1, price: 40, solid: true, colors: 'wood', use: 'play', shelf: 'games' },
  boardGame: { name: 'Board game', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'games' },
  poolTable: { name: 'Pool table', w: 3, h: 2, price: 165, solid: true, colors: 'wood', use: 'play', shelf: 'games' },
  pingPong: { name: 'Ping pong table', w: 3, h: 2, price: 135, solid: true, use: 'play', shelf: 'games' },
  foosball: { name: 'Foosball table', w: 2, h: 1, price: 100, solid: true, use: 'play', shelf: 'games' },
  airHockey: { name: 'Air hockey', w: 2, h: 1, price: 115, solid: true, use: 'play', shelf: 'games' },
  bowling: { name: 'Bowling set', w: 1, h: 1, price: 30, solid: true, use: 'play', shelf: 'games' },
  dartboard: { name: 'Dartboard', w: 1, h: 1, price: 25, solid: true, use: 'play', shelf: 'games' },
  trampoline: { name: 'Mini trampoline', w: 2, h: 2, price: 75, solid: true, colors: 'pastel', act: 'bounce', shelf: 'games' },
  ballPit: { name: 'Ball pit', w: 2, h: 2, price: 70, solid: true, colors: 'pastel', act: 'bounce', shelf: 'games' },
  rockingHorse: { name: 'Rocking horse', w: 1, h: 1, price: 45, solid: true, colors: 'pastel', act: 'sit', shelf: 'games' },

  // ---- fitness ----
  yogaMat: { name: 'Yoga mat', w: 1, h: 1, price: 15, solid: true, colors: 'pastel', act: 'stretch', shelf: 'fitness' },
  balanceBoard: { name: 'Balance board', w: 1, h: 1, price: 25, solid: true, colors: 'wood', act: 'stretch', shelf: 'fitness' },
  foamRoller: { name: 'Foam roller', w: 1, h: 1, price: 11, solid: true, colors: 'pastel', act: 'stretch', shelf: 'fitness' },
  hulaHoop: { name: 'Hula hoop', w: 1, h: 1, price: 9, solid: true, act: 'stretch', shelf: 'fitness' },
  jumpRope: { name: 'Jump rope', w: 1, h: 1, price: 11, solid: true, act: 'run', shelf: 'fitness' },
  stepper: { name: 'Stair stepper', w: 1, h: 1, price: 60, solid: true, act: 'run', shelf: 'fitness' },
  elliptical: { name: 'Elliptical', w: 1, h: 1, price: 105, solid: true, act: 'run', shelf: 'fitness' },
  treadmill: { name: 'Treadmill', w: 1, h: 1, price: 105, solid: true, act: 'run', shelf: 'fitness' },
  rowingMachine: { name: 'Rowing machine', w: 2, h: 1, price: 100, solid: true, act: 'bike', shelf: 'fitness' },
  exerciseBike: { name: 'Exercise bike', w: 1, h: 1, price: 85, solid: true, colors: 'pastel', act: 'bike', shelf: 'fitness' },
  gymBall: { name: 'Gym ball', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', act: 'bounce', shelf: 'fitness' },
  dumbbells: { name: 'Dumbbells', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', act: 'lift', shelf: 'fitness' },
  kettlebells: { name: 'Kettlebells', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', act: 'lift', shelf: 'fitness' },
  medicineBalls: { name: 'Medicine balls', w: 1, h: 1, price: 30, solid: true, act: 'lift', shelf: 'fitness' },
  weightBench: { name: 'Weight bench', w: 2, h: 1, price: 85, solid: true, act: 'lift', shelf: 'fitness' },
  pullUpBar: { name: 'Pull-up bar', w: 1, h: 1, price: 55, solid: true, act: 'pullup', shelf: 'fitness' },
  punchingBag: { name: 'Punching bag', w: 1, h: 1, price: 55, solid: true, colors: 'pastel', act: 'punch', shelf: 'fitness' },
  speedBag: { name: 'Speed bag', w: 1, h: 1, price: 40, solid: true, act: 'punch', shelf: 'fitness' },
  boxingDummy: { name: 'Boxing dummy', w: 1, h: 1, price: 90, solid: true, act: 'punch', shelf: 'fitness' },
  climbingWall: { name: 'Climbing wall', w: 2, h: 1, price: 165, solid: true, act: 'lift', shelf: 'fitness' },
  resistanceBands: { name: 'Resistance tube', w: 1, h: 1, price: 14, solid: false, colors: 'pastel', act: 'band', shelf: 'fitness' },
  tubeLight: { name: 'Light tube (blue)', w: 1, h: 1, price: 10, solid: true, act: 'band', shelf: 'fitness' },
  tubeMedium: { name: 'Medium tube (red)', w: 1, h: 1, price: 15, solid: true, act: 'band', shelf: 'fitness' },
  tubeHeavy: { name: 'Heavy tube (green)', w: 1, h: 1, price: 20, solid: true, act: 'band', shelf: 'fitness' },
  tubeXHeavy: { name: 'Extra-heavy tube (black)', w: 1, h: 1, price: 25, solid: true, act: 'band', shelf: 'fitness' },
  tubeSet: { name: 'Tube set (all 5)', w: 1, h: 1, price: 60, solid: true, act: 'band', shelf: 'fitness' },

  // ---- pet corner ----
  petBed: { name: 'Pet bed', w: 1, h: 1, price: 25, solid: false, top: true, colors: 'pastel', pet: 'sleep', shelf: 'petstuff' },
  petSofa: { name: 'Pet sofa', w: 1, h: 1, price: 30, solid: true, colors: 'pastel', pet: 'sleep', shelf: 'petstuff' },
  petBasket: { name: 'Pet basket', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', pet: 'sleep', shelf: 'petstuff' },
  petHammock: { name: 'Pet hammock', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', pet: 'sleep', shelf: 'petstuff' },
  petTent: { name: 'Pet tent', w: 1, h: 1, price: 35, solid: true, colors: 'pastel', pet: 'sleep', shelf: 'petstuff' },
  doghouse: { name: 'Doghouse', w: 1, h: 1, price: 45, solid: true, colors: 'wood', pet: 'sleep', use: 'admire', shelf: 'petstuff' },
  catTower: { name: 'Cat tower', w: 1, h: 1, price: 60, solid: true, colors: 'pastel', pet: 'perch', use: 'admire', shelf: 'petstuff' },
  scratchPost: { name: 'Scratching post', w: 1, h: 1, price: 19, solid: true, colors: 'pastel', pet: 'perch', shelf: 'petstuff' },
  birdPerch: { name: 'Bird perch', w: 1, h: 1, price: 25, solid: true, pet: 'perch', shelf: 'petstuff' },
  petStairs: { name: 'Pet stairs', w: 1, h: 1, price: 25, solid: true, colors: 'pastel', pet: 'perch', shelf: 'petstuff' },
  foodBowl: { name: 'Food bowl', w: 1, h: 1, price: 6, solid: false, top: true, colors: 'pastel', pet: 'eat', use: 'feed', shelf: 'petstuff' },
  fountain: { name: 'Water fountain', w: 1, h: 1, price: 19, solid: false, top: true, pet: 'eat', shelf: 'petstuff' },
  treatJar: { name: 'Treat jar', w: 1, h: 1, price: 6, solid: false, top: true, pet: 'eat', shelf: 'petstuff' },
  petBall: { name: 'Pet ball', w: 1, h: 1, price: 8, solid: false, top: true, pet: 'chase', shelf: 'petstuff' },
  toyMouse: { name: 'Toy mouse', w: 1, h: 1, price: 4, solid: false, top: true, pet: 'chase', shelf: 'petstuff' },
  chewBone: { name: 'Chew bone', w: 1, h: 1, price: 5, solid: false, top: true, pet: 'chase', shelf: 'petstuff' },
  hamsterWheel: { name: 'Hamster wheel', w: 1, h: 1, price: 25, solid: true, pet: 'chase', shelf: 'petstuff' },
  sandbox: { name: 'Sandbox', w: 1, h: 1, price: 19, solid: true, pet: 'chase', shelf: 'petstuff' },
  petTunnel: { name: 'Pet tunnel', w: 2, h: 1, price: 25, solid: true, colors: 'pastel', pet: 'chase', shelf: 'petstuff' },
  agility: { name: 'Agility hurdle', w: 1, h: 1, price: 15, solid: true, pet: 'chase', shelf: 'petstuff' },

  // ---- seasonal ----
  rangoli: { name: 'Rangoli', w: 2, h: 2, price: 20, solid: false, shelf: 'seasonal', looks: ['Classic', 'Lotus', 'Star burst', 'Flower ring', 'Diya'] },
  pookalam: { name: 'Pookalam', w: 2, h: 2, price: 20, solid: false, shelf: 'seasonal' },
  pumpkin: { name: 'Jack-o-lantern', w: 1, h: 1, price: 19, solid: true, use: 'admire', shelf: 'seasonal' },
  ghost: { name: 'Friendly ghost', w: 1, h: 1, price: 25, solid: true, use: 'admire', shelf: 'seasonal' },
  cauldron: { name: 'Bubbling cauldron', w: 1, h: 1, price: 35, solid: true, use: 'cook', shelf: 'seasonal' },
  tombstone: { name: 'Spooky tombstone', w: 1, h: 1, price: 19, solid: true, use: 'admire', shelf: 'seasonal' },
  scarecrow: { name: 'Scarecrow', w: 1, h: 1, price: 30, solid: true, use: 'admire', shelf: 'seasonal' },
  candyBowl: { name: 'Candy bowl', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
  batGarland: { name: 'Bat garland', w: 1, h: 1, price: 11, solid: true, use: 'admire', shelf: 'seasonal' },
  witchHat: { name: 'Witch hat', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
  christmasTree: { name: 'Holiday tree', w: 1, h: 1, price: 70, solid: true, use: 'admire', shelf: 'seasonal' },
  snowman: { name: 'Snowman', w: 1, h: 1, price: 25, solid: true, use: 'admire', shelf: 'seasonal' },
  sleigh: { name: 'Sleigh', w: 2, h: 1, price: 115, solid: true, colors: 'pastel', act: 'sit', shelf: 'seasonal' },
  reindeer: { name: 'Reindeer plush', w: 1, h: 1, price: 35, solid: true, use: 'hug', shelf: 'seasonal' },
  snowflakeLamp: { name: 'Snowflake lamp', w: 1, h: 1, price: 30, solid: true, use: 'admire', shelf: 'seasonal' },
  stocking: { name: 'Christmas stocking', w: 1, h: 1, price: 8, solid: false, top: true, colors: 'pastel', shelf: 'seasonal' },
  wreath: { name: 'Wreath', w: 1, h: 1, price: 19, solid: true, use: 'admire', shelf: 'seasonal' },
  candyCane: { name: 'Giant candy cane', w: 1, h: 1, price: 15, solid: true, use: 'admire', shelf: 'seasonal' },
  gingerbread: { name: 'Gingerbread house', w: 1, h: 1, price: 15, solid: false, top: true, shelf: 'seasonal' },
  menorah: { name: 'Menorah', w: 1, h: 1, price: 19, solid: false, top: true, shelf: 'seasonal' },
  skyLantern: { name: 'Akash kandil', w: 1, h: 1, price: 25, solid: true, use: 'admire', shelf: 'seasonal' },
  eidLantern: { name: 'Fanoos lantern', w: 1, h: 1, price: 25, solid: true, use: 'admire', shelf: 'seasonal' },
  crescentLamp: { name: 'Crescent moon lamp', w: 1, h: 1, price: 30, solid: true, use: 'admire', shelf: 'seasonal' },
  lanternString: { name: 'Lantern string', w: 1, h: 1, price: 25, solid: true, use: 'admire', shelf: 'seasonal' },
  diya: { name: 'Diya lamp', w: 1, h: 1, price: 6, solid: false, top: true, shelf: 'seasonal' },
  lotusLamp: { name: 'Lotus lamp', w: 1, h: 1, price: 11, solid: false, top: true, shelf: 'seasonal' },
  greenBunting: { name: 'Green bunting', w: 1, h: 1, price: 11, solid: true, use: 'admire', shelf: 'seasonal' },
  marigold: { name: 'Marigold toran', w: 1, h: 1, price: 15, solid: true, use: 'admire', shelf: 'seasonal' },
  mithaiBox: { name: 'Mithai box', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'seasonal' },
  sparklers: { name: 'Sparkler bucket', w: 1, h: 1, price: 11, solid: true, use: 'admire', shelf: 'seasonal' },
  gulal: { name: 'Gulal colours', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
  dandiya: { name: 'Dandiya sticks', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
  garbaLamp: { name: 'Garba pot lamp', w: 1, h: 1, price: 19, solid: true, use: 'dance', shelf: 'seasonal' },
  modak: { name: 'Modak plate', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
  kite: { name: 'Patang kite', w: 1, h: 1, price: 11, solid: true, colors: 'pastel', use: 'play', shelf: 'seasonal' },
  pongalPot: { name: 'Pongal pot', w: 1, h: 1, price: 15, solid: true, use: 'cook', shelf: 'seasonal' },
  bonfire: { name: 'Lohri bonfire', w: 1, h: 1, price: 25, solid: true, use: 'warm', shelf: 'seasonal' },
  dhol: { name: 'Dhol', w: 1, h: 1, price: 30, solid: true, use: 'drum', shelf: 'seasonal' },
  rakhiThali: { name: 'Rakhi thali', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'seasonal' },
  dahiHandi: { name: 'Dahi handi', w: 1, h: 1, price: 19, solid: true, use: 'admire', shelf: 'seasonal' },
  indianFlag: { name: 'Tiranga flag', w: 1, h: 1, price: 15, solid: true, use: 'admire', shelf: 'seasonal' },
  tricolourBalloons: { name: 'Tricolour balloons', w: 1, h: 1, price: 11, solid: true, use: 'admire', shelf: 'seasonal' },
  datesPlate: { name: 'Plate of dates', w: 1, h: 1, price: 6, solid: false, top: true, shelf: 'seasonal' },
  sheerKhurma: { name: 'Sheer khurma', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
  prayerMat: { name: 'Prayer mat', w: 1, h: 2, price: 15, solid: false, shelf: 'seasonal' },
  biryaniPot: { name: 'Biryani handi', w: 1, h: 1, price: 11, solid: false, top: true, shelf: 'seasonal' },
  partyBalloons: { name: 'Party balloons', w: 1, h: 1, price: 11, solid: true, use: 'admire', shelf: 'seasonal' },
  heartBalloon: { name: 'Heart balloons', w: 1, h: 1, price: 11, solid: true, use: 'admire', shelf: 'seasonal' },
  clover: { name: 'Lucky clover', w: 1, h: 1, price: 11, solid: true, use: 'water', shelf: 'seasonal' },
  eggBasket: { name: 'Egg basket', w: 1, h: 1, price: 9, solid: false, top: true, shelf: 'seasonal' },
  easterBunny: { name: 'Easter bunny', w: 1, h: 1, price: 25, solid: true, use: 'hug', shelf: 'seasonal' },
  easterLilies: { name: 'Easter lilies', w: 1, h: 1, price: 14, solid: true, use: 'water', shelf: 'seasonal' },
  hotCrossBuns: { name: 'Hot cross buns', w: 1, h: 1, price: 8, solid: false, top: true, shelf: 'seasonal' },
};
// Shop shelves in order. Items list their shelf; items with no shelf (the starter desk and chair, retired bathroom pieces) aren't sold.
export const SHELVES = [
  { id: 'cozy', label: 'Seating' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'living', label: 'Living room' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'plants', label: 'Plants' },
  { id: 'decor', label: 'Decor' },
  { id: 'work', label: 'Workspace' },
  { id: 'fun', label: 'Hobbies' },
  { id: 'games', label: 'Games' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'petstuff', label: 'Pet corner' },
  { id: 'seasonal', label: 'Seasonal' },
];
const FIRST_ITEMS = {
  cozy: ['beanbag', 'armchair', 'sofa', 'floorCushion', 'barStool'],
  bedroom: ['bed', 'nightstand', 'dresser', 'wardrobe', 'clothesRack', 'mirror'],
  living: ['tv', 'fireplace', 'coffeeTable', 'sideTable', 'bookshelf', 'standingFan', 'grandClock'],
  kitchen: ['counter', 'stove', 'sink', 'fridge', 'diningTable', 'microwave', 'teapot', 'fruitBowl', 'cake'],
  plants: ['cactus', 'plant', 'sunflower', 'bonsai', 'palm', 'tulips', 'fig', 'terrarium', 'succulent'],
  decor: ['books', 'lamp', 'globe', 'rug', 'roundRug', 'plush', 'plushHead', 'sharkPlushSmall', 'easel'],
  work: ['gamingDesk', 'pcDesk', 'workTable', 'gamingChair', 'officeChair', 'miniFridge', 'coffee', 'energyCan', 'soda', 'wine'],
  fun: ['recordPlayer', 'guitar', 'piano', 'synth', 'drumKit', 'djDeck', 'speaker', 'aquarium', 'telescope'],
  games: ['arcade', 'gameConsole', 'poolTable', 'foosball', 'trampoline'],
  fitness: ['gymBall', 'dumbbells', 'punchingBag', 'exerciseBike', 'treadmill'],
  petstuff: ['catTower', 'doghouse', 'petBed', 'petBall'],
  seasonal: ['pumpkin', 'christmasTree', 'snowman'],
};
for (const [shelf, keys] of Object.entries(FIRST_ITEMS)) for (const k of keys) ITEMS[k].shelf = shelf;

// Every style of a piece is sold as its own item, at the original's price: `${item}_${s}` (style s of item; style 0 is
// the item itself). In a room a piece is still stored as { item, s }, so drawing and everything a piece does is unchanged;
// only the shop, storage and placing see the styled items. A placed piece in a style goes back to storage as that style's
// item, so pieces styled before the split simply become the new item.
export const STYLE_OF = {};
for (const [k, it] of Object.entries({ ...ITEMS })) {
  if (!it.looks) continue;
  const noun = /^[A-Z][a-z]/.test(it.name) ? it.name[0].toLowerCase() + it.name.slice(1) : it.name; // 'TV stand' stays as it is
  it.looks.forEach((look, s) => {
    if (!s) return;
    const last = look.toLowerCase().split(' ').pop(), lower = noun.toLowerCase();
    const name = lower.includes(last) || last.includes(lower.split(' ').pop()) ? look : `${look} ${noun}`;
    const { looks: _l, ...rest } = it;
    ITEMS[`${k}_${s}`] = { ...rest, name };
    STYLE_OF[`${k}_${s}`] = [k, s];
  });
  it.styles = it.looks;
  delete it.looks;
}
/** [the item a piece is stored as, its style] for a shop/storage item. */
export const styleOf = (k) => STYLE_OF[k] ?? [k, 0];
/** The shop/storage item for a placed piece: its style's own item. */
export const styledItem = (item, s) => (s && ITEMS[`${item}_${s}`] ? `${item}_${s}` : item);
ITEMS.giftBox.shelf = 'decor'; // sending gifts works all year, so the box is always for sale

// Festivals: from `before` days ahead to `after` days after the main day, the festival's items lead the Seasonal shelf
// (everything stays for sale all year). date: 'MM-DD' every year, 'easter' (worked out), or
// per-year dates for festivals that follow the moon. Those are best-known dates and can be a day off (Eid depends on
// the moon sighting): check them, and add next year's before it starts.
export const EVENTS = [
  { id: 'newyear', name: 'New Year', emoji: '🎉', date: '01-01', before: 5, after: 1, items: ['partyBalloons', 'sparklers'] },
  { id: 'sankranti', name: 'Lohri, Makar Sankranti & Pongal', emoji: '🪁', date: '01-14', before: 4, after: 3, items: ['kite', 'bonfire', 'pongalPot'] },
  { id: 'republic', name: 'Republic Day', emoji: '🇮🇳', date: '01-26', before: 3, after: 1, items: ['indianFlag', 'tricolourBalloons'] },
  { id: 'valentine', name: "Valentine's Day", emoji: '💝', date: '02-14', before: 7, after: 1, items: ['heartBalloon'] },
  { id: 'holi', name: 'Holi', emoji: '🎨', date: { 2026: '03-04', 2027: '03-22' }, before: 7, after: 2, items: ['gulal', 'colourRug'] },
  { id: 'stpatrick', name: "St Patrick's Day", emoji: '☘️', date: '03-17', before: 5, after: 1, items: ['clover'] },
  // The whole of Ramadan, then Eid al-Fitr.
  { id: 'eid', name: 'Ramadan & Eid al-Fitr', emoji: '🌙', date: { 2026: '03-20', 2027: '03-10' }, before: 30, after: 3, items: ['eidLantern', 'crescentLamp', 'datesPlate', 'sheerKhurma', 'prayerMat', 'lanternString'] },
  { id: 'easter', name: 'Good Friday & Easter', emoji: '🐣', date: 'easter', before: 10, after: 2, items: ['eggBasket', 'easterBunny', 'easterLilies', 'hotCrossBuns'] },
  { id: 'baisakhi', name: 'Baisakhi & Bihu', emoji: '🌾', date: '04-14', before: 4, after: 3, items: ['dhol', 'marigold'] },
  { id: 'buddha', name: 'Buddha Purnima', emoji: '🪷', date: { 2026: '05-01', 2027: '05-20' }, before: 4, after: 2, items: ['lotusLamp', 'diya'] },
  { id: 'eidadha', name: 'Eid al-Adha', emoji: '🌙', date: { 2026: '05-27', 2027: '05-17' }, before: 5, after: 3, items: ['eidLantern', 'crescentLamp', 'biryaniPot', 'prayerMat'] },
  { id: 'independence', name: 'Independence Day', emoji: '🇮🇳', date: '08-15', before: 4, after: 1, items: ['indianFlag', 'tricolourBalloons', 'kite'] },
  { id: 'onam', name: 'Onam', emoji: '🌼', date: { 2026: '08-26', 2027: '09-12' }, before: 9, after: 2, items: ['pookalam', 'marigold'] },
  { id: 'rakhi', name: 'Raksha Bandhan', emoji: '🧵', date: { 2026: '08-28', 2027: '08-17' }, before: 5, after: 1, items: ['rakhiThali', 'mithaiBox'] },
  { id: 'milad', name: 'Milad-un-Nabi', emoji: '🕌', date: { 2026: '08-26', 2027: '08-15' }, before: 4, after: 2, items: ['greenBunting', 'crescentLamp', 'lanternString'] },
  { id: 'janmashtami', name: 'Janmashtami', emoji: '🪈', date: { 2026: '09-04', 2027: '08-25' }, before: 4, after: 1, items: ['dahiHandi', 'mithaiBox'] },
  { id: 'ganesh', name: 'Ganesh Chaturthi', emoji: '🐘', date: { 2026: '09-14', 2027: '09-04' }, before: 4, after: 10, items: ['modak', 'marigold', 'dhol'] },
  // Navratri's nine nights run up to Dussehra, alongside Durga Puja.
  { id: 'navratri', name: 'Navratri, Durga Puja & Dussehra', emoji: '🪔', date: { 2026: '10-20', 2027: '10-09' }, before: 11, after: 2, items: ['dandiya', 'garbaLamp', 'marigold', 'dhol'] },
  { id: 'halloween', name: 'Halloween', emoji: '🎃', date: '10-31', before: 14, after: 2, items: ['pumpkin', 'ghost', 'cauldron', 'tombstone', 'candyBowl', 'scarecrow', 'batGarland', 'witchHat'] },
  { id: 'diwali', name: 'Diwali', emoji: '🪔', date: { 2026: '11-08', 2027: '10-29' }, before: 10, after: 3, items: ['diya', 'rangoli', 'skyLantern', 'mithaiBox', 'sparklers', 'lanternString', 'marigold'] },
  { id: 'gurpurab', name: 'Guru Nanak Jayanti', emoji: '🕯️', date: { 2026: '11-24', 2027: '11-14' }, before: 4, after: 1, items: ['diya', 'candles', 'lanternString'] },
  { id: 'hanukkah', name: 'Hanukkah', emoji: '🕎', date: { 2026: '12-04', 2027: '12-24' }, before: 3, after: 8, items: ['menorah'] },
  { id: 'christmas', name: 'Christmas', emoji: '🎄', date: '12-25', before: 24, after: 6, items: ['christmasTree', 'snowman', 'sleigh', 'reindeer', 'gingerbread', 'snowflakeLamp', 'stocking', 'wreath', 'candyCane'] },
];

const DAY = 86_400_000;
// Easter Sunday (Gregorian calendar, anonymous algorithm).
export function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
function mainDay(ev, y) {
  if (ev.date === 'easter') return easterSunday(y);
  const md = typeof ev.date === 'string' ? ev.date : ev.date[y];
  if (!md) return null;
  const [m, d] = md.split('-').map(Number);
  return new Date(y, m - 1, d);
}
// Each festival's next window that hasn't ended yet (windows can cross New Year), soonest first.
function windows(now) {
  const out = [];
  for (const ev of EVENTS) for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
    const day = mainDay(ev, y);
    if (!day) continue;
    const from = new Date(+day - ev.before * DAY), ends = new Date(+day + (ev.after + 1) * DAY);
    if (ends > now) { out.push({ ...ev, day, from, ends }); break; }
  }
  return out.sort((a, b) => a.from - b.from);
}
export const activeEvents = (now = new Date()) => windows(now).filter((e) => e.from <= now);
export const nextEvent = (now = new Date()) => windows(now).find((e) => e.from > now) ?? null;
export const USES = [...new Set(Object.values(ITEMS).map((i) => i.use).filter(Boolean))];
// What clicking a drink does. caffeine: minutes of the shared effect. rest: minutes of break. tipsy: cosmetic sway.
// Drinks cost nothing and are never consumed; the window they open is the only limit.
export const DRINKS = {
  coffeeMachine: { caffeine: 10 },
  coffee: { caffeine: 10 },
  energyCan: { caffeine: 10 },
  wine: { rest: 2, tipsy: true },
};

// The claw machine: what it can drop and how likely each is. Weights are whole numbers that add up to 100.
// Lots of small trinkets to scoop up, a few plushes to hope for, all existing catalog items.
export const CLAW_PRIZES = [
  // small trinkets: the usual haul
  { item: 'candyBowl', weight: 7 },
  { item: 'giftBox', weight: 7 },
  { item: 'snowGlobe', weight: 7 },
  { item: 'photoFrames', weight: 7 },
  { item: 'candles', weight: 6 },
  { item: 'hourglass', weight: 6 },
  { item: 'fairyJar', weight: 6 },
  { item: 'jewelryBox', weight: 6 },
  { item: 'diya', weight: 5 },
  { item: 'lotusLamp', weight: 5 },
  { item: 'succulent', weight: 4 },
  { item: 'mushrooms', weight: 4 },
  { item: 'vase', weight: 4 },
  { item: 'stocking', weight: 3 },
  { item: 'eggBasket', weight: 3 },
  { item: 'hotCrossBuns', weight: 3 },
  { item: 'mithaiBox', weight: 3 },
  { item: 'datesPlate', weight: 2 },
  // plushes and showpieces: the good stuff
  { item: 'plush', weight: 3 },
  { item: 'easterBunny', weight: 2 },
  { item: 'sculpture', weight: 1 },
  { item: 'reindeer', weight: 1 },
  { item: 'discoBall', weight: 1 },
  { item: 'sharkPlush', weight: 1 },
  { item: 'sharkPlushSmall', weight: 2 },
  { item: 'bigTeddy', weight: 1 },
];
export const CLAW_COST = 5;
export const CLAW_COOLDOWN_MS = 30 * 60_000;

// r is a random number in [0, 1): injectable so the test can walk the whole range.
export function clawPrize(r = Math.random()) {
  let roll = Math.min(Math.max(r, 0), 0.999999) * 100;
  for (const p of CLAW_PRIZES) {
    roll -= p.weight;
    if (roll < 0) return p;
  }
  return CLAW_PRIZES[0];
}

// A wait belongs to the player who used the piece, not to the piece: anyone in the house can use the claw or a
// making piece, and each of them waits on their own clock. A key names one piece inside one house, and `p.ready`
// is a map from that key to the moment the wait ends. The key includes the item, so swapping a piece in the same
// slot starts a fresh wait.
export const readyKey = (r, index, item) => `${r}:${index}:${item}`;

// When this player is next ready to use that piece, or 0 when they are ready now.
export const pieceReadyAt = (p, key, now = Date.now()) => {
  const at = p?.ready?.[key];
  return Number.isFinite(at) && at > now ? at : 0;
};

export function setPieceReady(p, key, until) {
  p.ready = { ...(p.ready ?? {}), [key]: until };
  return p.ready;
}

// What each making piece can produce: only things that make sense for it. A piece picks uniformly from its own
// pool, so no object inside a pool is rarer than another.
export const CRAFT = {
  potteryWheel: ['vase', 'sculpture', 'bust', 'mushrooms'],
  easel: ['photoFrames', 'vase', 'sculpture', 'bust'],
  loom: ['rug', 'roundRug', 'ovalRug', 'runnerRug'],
  craftTable: ['candles', 'photoFrames', 'snowGlobe'],
  sewingTable: ['plush', 'bigTeddy', 'sharkPlush', 'sharkPlushSmall'],
};
export const CRAFT_COOLDOWN_MS = 20 * 60_000;
// A random piece from this piece's own pool, uniform across every object in it. Null when the thing you clicked
// is not a making piece at all, so a caller can tell that apart from a piece that has nothing to give.
export function craftItem(piece, r = Math.random()) {
  const pool = CRAFT[piece];
  if (!pool) return null;
  return pool[Math.floor(Math.min(Math.max(r, 0), 0.999999) * pool.length)];
}
// A handmade or gifted piece sells back for a quarter of the catalog price (free starter pieces fetch nothing).
export const craftedPrice = (item) => Math.floor((ITEMS[item]?.price ?? 0) / 4);

// A crafted piece comes out in one of its own colours when it has a palette, and a pastel otherwise.
export function craftColour(item, r = Math.random()) {
  const palette = colorsFor(item);
  const list = palette.length ? palette : PASTELS;
  return list[Math.min(list.length - 1, Math.floor(Math.min(Math.max(r, 0), 0.999999) * list.length))];
}

const hasOwn = (table, key) => typeof key === 'string' && Object.hasOwn(table, key);

// What is wrong with a crafted entry, in the same spirit as usernameProblem, or null when it is fine.
export function craftedProblem(entry) {
  if (!entry || typeof entry !== 'object') return 'That piece is missing.';
  if (!hasOwn(ITEMS, entry.item)) return 'That piece is not in the catalog.';
  if (typeof entry.col !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(entry.col)) return 'That colour is not a hex colour.';
  return null;
}
// Furniture remembers its colour by position in these lists: only ever add to the end.
export const PASTELS = ['#f4a6b8', '#9db4ee', '#8fd0a8', '#ffd27a', '#b89af0', '#f2b48a', '#e8e3dc', '#7a6a8a',
  '#e06a5a', '#f28a3a', '#6cbf7a', '#4fb0b0', '#5b7fd6', '#3a3448', '#fffaf3', '#c8805a'];
export const WOODS = ['#d9a06a', '#b07a4e', '#8a5a3c', '#f0d2a8', '#fffaf3', '#9db4ee', '#c8966a', '#5e3e2a', '#8fd0a8', '#f4a6b8'];
export const colorsFor = (item) => ({ pastel: PASTELS, wood: WOODS })[ITEMS[item]?.colors] ?? [];

// Pets cost a lot on purpose: at 1 coin per focused minute they take real study time to earn.
// coats: fur colours the owner can switch between for free (the first is the default).
export const PETS = {
  hamster: { name: 'Hamster', price: 300, coats: ['#f4cc99', '#fff1de', '#d1ae99', '#c3bbc6'] },
  duckling: { name: 'Duckling', price: 350, coats: ['#ffe48b', '#fff9f1', '#d1e4ab'] },
  frog: { name: 'Frog', price: 400, coats: ['#a1d6b2', '#f8c0cd', '#adbfed', '#ffd88b'] },
  piglet: { name: 'Piglet', price: 420, coats: ['#f8c9cd', '#f4bf99', '#ecddd4'] },
  sheep: { name: 'Lamb', price: 450, coats: ['#fff9f1', '#ecddef', '#f4ccd4', '#827883'] },
  turtle: { name: 'Turtle', price: 480, coats: ['#a1bb83', '#dfae7e', '#93bde8', '#c3a9ef'] },
  bunny: { name: 'Bunny', price: 500, coats: ['#fff4ea', '#dfb48b', '#c3bbc6', '#f4ccd4'] },
  hedgehog: { name: 'Hedgehog', price: 550, coats: ['#b69374', '#ecddcd', '#9d8e9c'] },
  penguin: { name: 'Penguin', price: 600, coats: ['#67718a', '#82808b', '#8fa9cd'] },
  cat: { name: 'Cat', price: 650, coats: ['#f4b371', '#c3bbc6', '#746b76', '#fff1de', '#dfb48b'] },
  puppy: { name: 'Puppy', price: 750, coats: ['#d1a07c', '#f4cc7e', '#fff4ea', '#827371'] },
  capybara: { name: 'Capybara', price: 800, coats: ['#d1a57e', '#b68e6f', '#dfbf99'] },
  koala: { name: 'Koala', price: 700, coats: ['#b6aec0', '#d1c2b2', '#9d9ba6'] },
  owl: { name: 'Owl', price: 850, coats: ['#bd9b7c', '#ece6de', '#9d8ea6'] },
  cow: { name: 'Cow', price: 900, coats: ['#fff9f1', '#f4bf99'] },
  raccoon: { name: 'Raccoon', price: 880, coats: ['#b6aec0', '#d1b497', '#9d8e8b'] },
  fox: { name: 'Fox', price: 950, coats: ['#f49b56', '#eceef2', '#aaa7b2'] },
  unicorn: { name: 'Unicorn', price: 1800, coats: ['#fff9f1', '#f4ccd4', '#d7e4f4', '#ecddef'] },
  elephant: { name: 'Baby elephant', price: 1100, coats: ['#dbd9f9', '#c3e4eb', '#dbd9de', '#f9d6de'] },
  dragon: { name: 'Baby dragon', price: 2000, coats: ['#a1d6b2', '#c3a9ef', '#f69b99', '#93bde8'] },
  trex: { name: 'Baby T-rex', price: 1500, coats: ['#a1d68b', '#bddd83', '#adbfed', '#f6b3c0'] },
  platypus: { name: 'Platypus', price: 1000, coats: ['#6bbbb9', '#86c2b2', '#75add9'] },
};
// Things pets can wear. Bought once, then put on any of your pets for free.
export const PET_ACCS = {
  bow: { name: 'Bow', price: 40 },
  bell: { name: 'Bell collar', price: 40 },
  bandana: { name: 'Bandana', price: 50 },
  flowers: { name: 'Flower crown', price: 60 },
  beanie: { name: 'Beanie', price: 60 },
  glasses: { name: 'Heart glasses', price: 70 },
  partyHat: { name: 'Party hat', price: 80 },
  crown: { name: 'Crown', price: 150 },
  fedora: { name: 'Fedora', price: 60 },
  scarf: { name: 'Cozy scarf', price: 45 },
  shades: { name: 'Cool shades', price: 70 },
  cap: { name: 'Ball cap', price: 50 },
  topHat: { name: 'Top hat', price: 90 },
  witchHat: { name: 'Witch hat', price: 80 },
  halo: { name: 'Halo', price: 120 },
  santaHat: { name: 'Santa hat', price: 70 },
  headphones: { name: 'Headphones', price: 85 },
  bunnyEars: { name: 'Bunny ears', price: 55 },
  starClip: { name: 'Star clip', price: 30 },
  flower: { name: 'Flower', price: 30 },
  cape: { name: 'Hero cape', price: 100 },
};
export const MAX_PETS = 4;
// Bond grows by a minute for every focus minute a pet spends out in your room: level 1 at 25 min, 2 at 100, ... 5 at 625.
export const bondLevel = (bond = 0) => Math.min(5, Math.floor(Math.sqrt(bond / 25)));
// A pet also bonds with the people who fuss over it: every pat, bowl filled and ball thrown counts. Guests are
// ranked by this, and it only ever shows in what the pet does — the number stays off the screen.
export const GUEST_BOND_STEP = { pat: 1, feed: 2, fetch: 1 };
export const guestBond = (pet, id) => Math.max(0, Number(pet?.visitorBonds?.[id]) || 0);
// Returns the new bond, capped so a saved pet cannot grow a silly number.
export function addGuestBond(pet, id, n = GUEST_BOND_STEP.pat) {
  if (!pet || !id) return 0;
  pet.visitorBonds = pet.visitorBonds ?? {};
  pet.visitorBonds[id] = Math.min(999, guestBond(pet, id) + Math.max(0, n));
  return pet.visitorBonds[id];
}
// A guest's level with a pet, 0-3: 4 interactions for it to notice you, 16 to come over, 36 to show off for you.
export const guestBondLevel = (bond = 0) => Math.min(3, Math.floor(Math.sqrt(Math.max(0, bond) / 4)));
// The guest a pet likes most: the one it seeks out when its owner is away. `keep` skips bonds that no longer mean
// anything here (someone who moved out of the house keeps their bond, but is not the pet's favourite any more).
export function favouriteGuest(pet, keep = null) {
  let best = null, top = 0;
  for (const [id, n] of Object.entries(pet?.visitorBonds ?? {})) {
    const v = Number(n) || 0;
    if (v > top && (!keep || keep(id))) { top = v; best = id; }
  }
  return best;
}

export const WALLPAPERS = ['#f6dcc0', '#cfe8d8', '#ddd5f5', '#fbd0d4', '#cfe1f7', '#f8edc0', '#fffaf3', '#e8d3c0', '#c9e4ef', '#e6d0ea',
  '#f4c8a0', '#b8e0c8', '#c8c0f0', '#f0b8c0', '#a8c8f0', '#f0e0a0', '#d8d0c8', '#3a4060', '#4a5a48', '#f0f0f0',
  '#ffe0cc', '#c4e8e0', '#f2d8f0', '#5a4a6a'];
export const WALL_PATTERNS = ['plain', 'stripes', 'dots', 'hearts', 'checks', 'stars', 'flowers', 'waves', 'diamonds', 'brick', 'grid', 'gingham', 'scallops', 'paws'];
export const FLOORS = ['#c8935f', '#b07a58', '#e0b382', '#9fae86', '#b3a2c9', '#d8a0a0', '#e8e3dc', '#8a7a8e', '#a8c4d8', '#d9b48a',
  '#7a5a40', '#e8d0b0', '#5a5a60', '#c0c8c8', '#e8b8a8', '#a8b8e0', '#88b098', '#f0e8d8', '#6a4a58', '#d8c068',
  '#c8a8e0', '#9ccab8', '#f0c8c8', '#4a4048'];
export const FLOOR_STYLES = ['planks', 'tiles', 'carpet', 'herringbone', 'marble', 'parquet', 'stone', 'checker', 'terrazzo', 'woven', 'harlequin'];
export const SKINS = ['#ffe0c8', '#f5c9a5', '#d9a07a', '#a8714f', '#6e4630', '#f8d4b4', '#e8b48a', '#c08a60', '#8a5a3a', '#4e3020'];
export const HAIRS = ['#2a1f27', '#5a3522', '#c89a3a', '#b8503a', '#5a4aa8', '#c8809a', '#4a9a8a', '#7a4a32', '#c8a870', '#9a90a0', '#8a3028', '#3a4a90', '#3a7a40'];
export const SHIRTS = ['#f48a8a', '#7fb2e8', '#8fd0a8', '#ffd27a', '#b89af0', '#f4b6d0', '#3a3448', '#f4f2ee', '#e8d2b0', '#5a8a5a', '#a0704a', '#4a5a90'];
export const STYLES = ['short', 'side part', 'buzz', 'spiky', 'curly', 'bob', 'long', 'ponytail', 'buns', 'messy', 'undercut', 'quiff', 'fauxhawk', 'topknot', 'slick', 'curtains', 'crop', 'mohawk', 'afro', 'wavy', 'shaggy', 'pixie', 'emo', 'bowl', 'twintails', 'manbun', 'wolf', 'sidelong', 'braids'];
export const FACES = ['happy', 'sleepy', 'wink', 'grin', 'surprised', 'blush', 'smirk', 'fierce', 'silly', 'calm', 'laugh', 'sad', 'cry', 'angry', 'shy', 'pout', 'starry'];
export const OUTFITS = ['tee', 'tie', 'sweater', 'jacket', 'hoodie', 'overalls', 'dress', 'skirt', 'striped', 'vest', 'tank', 'kimono', 'polo', 'suit', 'cardigan', 'apron', 'raincoat', 'sailor', 'hawaiian', 'puffer', 'flannel', 'varsity', 'denim', 'turtleneck'];
export const BODIES = ['regular', 'lean', 'athletic', 'chubby', 'broad', 'stocky', 'petite', 'curvy'];
export const SIZES = ['small', 'regular', 'tall']; // how big the character is drawn, relative to one tile
// Every entry but 'none' can be worn at the same time; 'none' is the empty slot that clears them.
export const ACCESSORIES = ['none', 'glasses', 'round', 'mask', 'earring', 'headphones', 'cap', 'beanie', 'catears', 'scar', 'stitch'];
// Scars are the one accessory kept to a wound palette: dark grey, dark red, or the wearer's own skin tone.
export const SCAR_ACCS = ['scar', 'stitch'];
export const SCAR_COLOURS = ['#4b4652', '#8c2b33'];

export const FOCUS_LENGTHS = [15, 20, 25, 45, 60, 90]; // one-tap picks
// Any length can be typed in too: a multiple of 5 minutes, from 10 minutes up to 3 hours.
export const isFocusLength = (n) => Number.isInteger(n) && n % 5 === 0 && n >= 10 && n <= 180;

// Room upgrades: each level makes the floor bigger. EXPAND_COST[n] is the price to reach level n.
export const ROOM_SIZES = [{ w: 10, h: 8 }, { w: 12, h: 9 }, { w: 14, h: 10 }, { w: 16, h: 11 }];
export const EXPAND_COST = [0, 250, 600, 1200];

// Plants want watering every few days, or they droop (looks only, nothing is lost).
export const THIRSTY_MS = 3 * 86_400_000;
export const isPlant = (item) => ITEMS[item]?.use === 'water';
// "Everyone" house to-dos: finishing one gives each person coins and money off their next shop buy, a few times a day.
export const TASK_COINS = 5, TASK_REWARDS_PER_DAY = 3;
export const discounted = (price, discount) => (discount ? Math.ceil(price * 0.9) : price);
// Selling something back from storage returns half what it cost (free starter pieces fetch nothing, so can't be sold).
export const sellPrice = (item) => Math.floor((ITEMS[item]?.price ?? 0) / 2);
// Gifts between housemates: a fixed amount, as often as the sender can afford, so coins only ever move.
export const GIFT_COINS = 10;
// Notes: the desk notes a player keeps, the copies they left, and their own notebook are each capped.
export const MAX_NOTES = 40;

// Notifications each player can switch on or off (system ones in a background tab, and pushes with Auralis closed).
export const NOTIFY = {
  dm: { label: 'Private & group messages', on: true },
  house: { label: 'House chat', on: false },
  todo: { label: 'To-do reminders', on: true },
  focus: { label: 'Focus session done', on: true },
  study: { label: 'A housemate starts studying', on: false },
};
export const wantsNotify = (prefs, kind) => prefs?.[kind] ?? NOTIFY[kind]?.on ?? false;
// Extra rooms: everyone starts with one; ROOM_COST[n] buys room number n + 1.
export const MAX_ROOMS = 3;
export const ROOM_COST = [0, 1500, 2500];
export const roomSize = (room) => ROOM_SIZES[room?.level ?? 0] ?? ROOM_SIZES[0];

// Cell kinds
export const VOID = 0, FLOOR = 1, WALL = 2, BLOCKED = 3, DOOR = 4;
const CORNER = 2; // tiles of wall kept at each end of an opening between rows

// rooms: [{ level?, furniture: [{ item, x, y }] }] in house order, filling each row of the square grid first.
// Rooms pack side by side by their real size, colsFor(n) per row, sharing one wall column. Along the floor it opens all the way
// so neighbours read as one big space, split only where the floors change; the back wall above it stays.
// Between rows, the wall band (the bottom wall above, the back wall below) opens wherever the floors overlap, except
// CORNER tiles of wall at each end, so a lower room still shows its wallpaper.
// The house's rooms in the order its members arranged them: `order` lists slot keys (`${playerId}:${roomIndex}`).
// A room the order does not name (one just bought) goes right after its owner's other rooms, so a member's rooms
// stay together; a member the order does not name at all (a new housemate) comes after everyone named.
export function orderSlots(slots, order = []) {
  const at = new Map(order.map((k, i) => [k, i]));
  const last = new Map();
  for (const s of slots) {
    const r = at.get(`${s.m.id}:${s.ri}`);
    if (r !== undefined) last.set(s.m.id, Math.max(last.get(s.m.id) ?? -1, r));
  }
  const rank = (s, i) => at.get(`${s.m.id}:${s.ri}`) ?? (last.has(s.m.id) ? last.get(s.m.id) + (1 + s.ri) / 1000 : order.length + i);
  return slots.map((s, i) => [rank(s, i), s]).sort((x, y) => x[0] - y[0]).map(([, s]) => s);
}

export function buildGrid(rooms) {
  const sizes = rooms.map(roomSize);
  const origins = [];
  const COLS = colsFor(rooms.length);
  let rowY = WALL_H;
  for (let start = 0; start < rooms.length; start += COLS) {
    let x = 1, rowH = 0;
    for (let i = start; i < Math.min(rooms.length, start + COLS); i++) {
      origins[i] = { x, y: rowY };
      x += sizes[i].w + 1;
      rowH = Math.max(rowH, sizes[i].h);
    }
    rowY += rowH + 1 + WALL_H;
  }
  const w = Math.max(ROOM_W + 2, ...origins.map((o, i) => o.x + sizes[i].w + 1));
  const h = Math.max(ROOM_H + WALL_H + 1, ...origins.map((o, i) => o.y + sizes[i].h + 1));
  const cell = new Uint8Array(w * h);
  const owner = new Int16Array(w * h).fill(-1);
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const set = (x, y, v) => { if (inside(x, y)) cell[y * w + x] = v; };
  const wallIfVoid = (x, y) => { if (inside(x, y) && cell[y * w + x] === VOID) cell[y * w + x] = WALL; };

  rooms.forEach((_, i) => {
    const o = origins[i], s = sizes[i];
    for (let y = o.y - WALL_H; y <= o.y + s.h; y++) {
      for (let x = o.x - 1; x <= o.x + s.w; x++) {
        if (x >= o.x && x < o.x + s.w && y >= o.y && y < o.y + s.h) { set(x, y, FLOOR); owner[y * w + x] = i; }
        else set(x, y, WALL);
      }
    }
  });
  rooms.forEach((_, i) => {
    const o = origins[i], s = sizes[i];
    if (i % COLS < COLS - 1 && i + 1 < rooms.length) {
      // Open the shared wall between side-by-side rooms wherever both have floor.
      const X = o.x + s.w, rows = Math.min(s.h, sizes[i + 1].h);
      for (let y = o.y; y < o.y + rows; y++) set(X, y, DOOR);
    }
  });
  // Rows link to the room above they actually share floor with. Rooms in one column drift apart when the rows
  // hold differently sized rooms (a grand row over a cozy one), so pairing room `i` with `i + COLS` could leave
  // it with no doorway at all; the room with the widest shared stretch always gets one.
  for (let start = COLS; start < rooms.length; start += COLS) {
    for (let i = start; i < Math.min(rooms.length, start + COLS); i++) {
      const o = origins[i], s = sizes[i];
      let up = -1, overlap = 0;
      for (let j = start - COLS; j < start; j++) {
        const ov = Math.min(o.x + s.w, origins[j].x + sizes[j].w) - Math.max(o.x, origins[j].x);
        if (ov > overlap) { overlap = ov; up = j; }
      }
      if (up < 0) continue; // a wider row below: this one is beyond the row above and gets out through its row
      const above = origins[up], as = sizes[up], left = Math.max(o.x, above.x), right = left + overlap;
      // Two tiles of wall stay at each end so the upper room keeps its wallpaper, unless that would leave a slot
      // too narrow to read as an entrance: then the whole shared stretch opens, so every room below shows a door.
      const wide = overlap >= 2 * CORNER + 2;
      const lo = wide ? left + CORNER : left, hi = wide ? right - CORNER : right;
      for (let y = above.y + as.h; y < o.y; y++) {
        for (let x = lo; x < hi; x++) set(x, y, DOOR);
        wallIfVoid(lo - 1, y); wallIfVoid(hi, y); // a shorter room above: wall in the way down
      }
    }
  }
  rooms.forEach((room, i) => {
    const o = origins[i];
    for (const f of room.furniture) {
      const it = ITEMS[f.item];
      if (!it?.solid) continue;
      const d = footprint(f);
      for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) set(o.x + f.x + x, o.y + f.y + y, BLOCKED);
    }
  });
  return { w, h, cols: COLS, cell, owner, origins, sizes, at: (x, y) => (inside(x, y) ? cell[y * w + x] : VOID) };
}

export const walkable = (k) => k === FLOOR || k === DOOR;

// Turning: rot 0 faces front, 1 and 3 sideways, 2 away. Sideways a piece's width and depth swap.
// Bed and bed-adjacent furniture can rotate (all beds, nightstands, bedside lamps, etc.).
// Seats turn too: each has a side view, or (beanbags, stools, the stump) looks the same from every side.
export const SEATS = new Set([
  'chair', 'diningChair', 'officeChair', 'gamingChair', 'armchair', 'clubChair', 'rockingChair', 'swingChair', 'saucerChair',
  'sofa', 'loveseat', 'bench', 'beanbag', 'gamerBeanbag', 'stumpSeat', 'barStool', 'sectional', 'chaise', 'pouf', 'ottoman', 'floorCushion',
]);
// Desks and tables turn too, each with a side view; the back of a plain table is its front seen the other way.
export const TABLES = new Set([
  'desk', 'workTable', 'pcDesk', 'gamingDesk', 'standingDesk', 'draftingTable', 'craftTable', 'makeupTable', 'diningTable',
  'coffeeTable', 'consoleTable', 'sideTable', 'puzzleTable', 'counter', 'island', 'foosball', 'airHockey', 'poolTable', 'pingPong',
]);
// Storage and the TV stand turn as well. Dressers and wardrobes stand against a wall, so they turn to their sides but
// never show their back.
export const STORAGE = new Set([
  'bookshelf', 'wardrobe', 'dresser', 'mediaConsole', 'toyChest', 'shoeRack', 'loom', 'clothesRack', 'miniFridge', 'fridge', 'stove', 'sink', 'tv',
]);
// Everything else that stands on the floor: pieces two tiles wide get side views; one-tile pieces turn front to back.
export const DECOR = new Set([
  'lamp', 'projector', 'globe', 'mirror', 'fireplace', 'aquarium', 'standingFan', 'grandClock', 'radiator', 'whiteboard', 'dressingScreen', 'telescope',
  'easel', 'speaker', 'recordPlayer', 'piano', 'synth', 'guitar', 'cello', 'drumKit', 'djDeck', 'arcade', 'trampoline', 'ballPit', 'discoBall',
  'gymBall', 'dumbbells', 'punchingBag', 'exerciseBike', 'treadmill', 'climbingWall', 'medicineBalls', 'plant', 'cactus', 'sunflower', 'palm',
  'tulips', 'fig', 'bonsai', 'bathtub', 'toilet', 'vanity', 'towelRack',
]);
const NO_BACK = new Set(['dresser', 'wardrobe', 'fireplace', 'radiator']);
const BED_ADJACENT = new Set([
  'bed', 'singleBed', 'daybed', 'cloudBed', 'petBed', 'hammock',
  'nightstand', 'bedsideLamp', 'alarmClock', 'blanketLadder',
]);
export const canRotate = (item) => {
  if (!item || item === 'bunkBed') return false; // a bunk bed is drawn from the side, so it stays facing the room
  if (BED_ADJACENT.has(item) || SEATS.has(item) || TABLES.has(item) || STORAGE.has(item) || DECOR.has(item)) return true;
  const it = ITEMS[item];
  if (!it) return false;
  if (it.wall) return false; // a wall piece only faces the room
  if (!it.solid && !it.top) return true; // rugs and floor mats
  return !!(it.act === 'sleep' || it.pet === 'sleep' || item.toLowerCase().includes('bed') || item.toLowerCase().includes('rug') || item.toLowerCase().includes('mat'));
};
export const footprint = (f) => { const it = ITEMS[f.item]; return (canRotate(f.item) && f.rot % 2) ? { w: it.h, h: it.w } : { w: it.w, h: it.h }; };
// Rugs, mats and beds are seen from above, so they turn as a whole picture; upright things show a side or their back.
export const lying = (it) => (!it?.wall && !it?.solid && !it?.top) || it?.h > it?.w || it?.act === 'sleep' || it?.pet === 'sleep' || (typeof it?.name === 'string' && it.name.toLowerCase().includes('bed'));
// The next way a piece can face. Square upright things only have a front and a back, except seats, which have sides.
export const nextRot = (f) => {
  if (!canRotate(f.item)) return 0;
  const it = ITEMS[f.item], r = f.rot ?? 0;
  if (NO_BACK.has(f.item)) return ({ 0: 1, 1: 3, 3: 0 })[r] ?? 0; // front, one side, the other side
  return it.w === it.h && !lying(it) && !SEATS.has(f.item) && !STORAGE.has(f.item) ? (r ? 0 : 2) : (r + 1) % 4;
};

// Lights you can switch on and off by clicking them in your room. Shared so the server checks the same list the client offers.
export const LIGHTS = new Set(['lamp', 'arcLamp', 'bedsideLamp', 'candles', 'neonHeart', 'fairyJar', 'floorCandle', 'snowflakeLamp', 'lanternString', 'diya', 'menorah', 'discoBall',
  'skyLantern', 'sparklers', 'garbaLamp', 'bonfire', 'eidLantern', 'crescentLamp', 'lotusLamp',
  // A fireplace is a light and a sound: switching it off puts the fire and its crackle out together.
  'fireplace']);

// Room-local placement check. Each layer only collides with itself: rugs, solid furniture, small tabletop things,
// and wall pieces, which hang on the wall band above the floor and never collide with anything on it.
const layer = (it) => (it.wall ? 3 : it.top ? 2 : it.solid ? 1 : 0);
export function canPlace(room, item, x, y, rot = 0) {
  const it = ITEMS[item];
  const s = roomSize(room);
  if (!it || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  const d = footprint({ item, rot: canRotate(item) ? rot : 0 });
  if (x < 0 || x + d.w > s.w) return false;
  // Wall pieces hang in the WALL_H wall tiles above the floor row (y = -1 is the tile against the floor, -WALL_H the
  // top one) and nowhere else; floor pieces start at the floor row and stay inside the room.
  if (it.wall ? y + d.h > 0 || y < -WALL_H : y < 0 || y + d.h > s.h) return false;
  return !room.furniture.some((f) => hits(f, it, x, y, d));
}
const hits = (f, it, x, y, d) => {
  const o = ITEMS[f.item], fd = o && footprint(f);
  return o && layer(o) === layer(it) && x < f.x + fd.w && f.x < x + d.w && y < f.y + fd.h && f.y < y + d.h;
};

// Workspace pieces swap out the same kind of piece in their spot (desk for desk, chair for chair, drink for laptop)
// instead of being blocked by it. Returns the indexes to send back to storage, or null if it can't go there.
const swapKind = (it) => (it?.table ? 'table' : it?.chair ? 'chair' : it?.top && it.shelf === 'work' ? 'top' : null);
export function placeSwaps(room, item, x, y) {
  const it = ITEMS[item], k = swapKind(it);
  const out = k ? room.furniture.flatMap((f, i) => (swapKind(ITEMS[f.item]) === k && hits(f, it, x, y, footprint({ item })) ? [i] : [])) : [];
  return canPlace({ ...room, furniture: room.furniture.filter((_, i) => !out.includes(i)) }, item, x, y) ? out : null;
}

// Studying together: +25% for each housemate focusing at the same time, up to double with four or more.
export const buddyMultiplier = (buddies) => 1 + 0.25 * Math.min(Number(buddies) || 0, 4);
export function focusReward(minutes, buddies) {
  return minutes + Math.ceil(minutes * (buddyMultiplier(buddies) - 1));
}
// Quitting early pays for the nearest quarter of the session reached: 0, 1/4, 1/2, 3/4 or all of it.
export const quitQuarter = (minutes, elapsedMs) => Math.min(4, Math.max(0, Math.round((elapsedMs / (minutes * 60_000)) * 4)));
export function quitReward(minutes, buddies, elapsedMs) {
  return Math.floor((focusReward(minutes, buddies) * quitQuarter(minutes, elapsedMs)) / 4);
}
// A paused timer is frozen: its end keeps moving out until it resumes.
export const focusEnd = (f, now = Date.now()) => (f.pausedAt ? f.endsAt + (now - f.pausedAt) : f.endsAt);

// Days in a row with a session, counted in the player's local days (tz = getTimezoneOffset() minutes).
export function streakDays(sessions, now, tz = 0) {
  const day = (t) => Math.floor((t - tz * 60_000) / 86_400_000);
  const days = new Set(sessions.map((s) => day(s.at)));
  let d = day(now);
  if (!days.has(d)) d--;
  let n = 0;
  while (days.has(d)) { n++; d--; }
  return n;
}
export const streakBonus = (days) => (days >= 30 ? 0.5 : days >= 7 ? 0.25 : days >= 3 ? 0.1 : 0);

export const quitMinutes =(minutes, elapsedMs) => Math.floor((minutes * quitQuarter(minutes, elapsedMs)) / 4);

// The start of a focus session, worked back from its end (paused time has moved the end out).
export const focusStart = (f, now = Date.now()) => focusEnd(f, now) - f.minutes * 60_000;

// Whole minutes shared by [from, to) and the caffeine window. Zero when either is missing or inverted.
export function caffeineOverlap(from, to, caffeineSince, caffeineUntil) {
  if (!Number.isFinite(caffeineSince) || !Number.isFinite(caffeineUntil) || caffeineUntil <= caffeineSince) return 0;
  return Math.max(0, Math.floor((Math.min(to, caffeineUntil) - Math.max(from, caffeineSince)) / 60_000));
}

// Caffeinated minutes of a whole session: what focus_done pays the bonus on.
export const caffeineMinutes = (f, caffeineSince, caffeineUntil, now = Date.now()) =>
  caffeineOverlap(focusStart(f, now), focusEnd(f, now), caffeineSince, caffeineUntil);

// Accounts: what's wrong with a sign-up field, in words a person can act on, or null when it's fine.
// Shared so the website can say it at once and the server still enforces it.
export function usernameProblem(name) {
  const u = String(name ?? '').trim();
  if (!u) return 'Pick a username.';
  if (u.includes('@')) return "A username can't be an email or have @ in it.";
  if (/\s/.test(u)) return "Usernames can't have spaces. Try _ or . instead, like study_buddy.";
  const bad = [...new Set(u.replace(/[A-Za-z0-9_.-]/g, ''))];
  if (bad.length) return `Usernames can't have ${bad.join(' ')} in them. Use only letters, numbers, _ . and -`;
  if (u.length < 3) return `Usernames need at least 3 characters (that one has ${u.length}).`;
  if (u.length > 20) return `Usernames can have at most 20 characters (that one has ${u.length}).`;
  return null;
}
export function emailProblem(email) {
  const e = String(email ?? '').trim();
  if (!e) return 'Enter your email address.';
  if (/\s/.test(e)) return "Email addresses can't have spaces.";
  const at = e.split('@');
  if (at.length < 2) return 'Your email needs an @, like name@example.com.';
  if (at.length > 2) return 'An email address has only one @.';
  if (!at[0]) return 'Add the part before the @, like name@example.com.';
  if (!/^[^.]+(\.[^.]+)*\.[A-Za-z]{2,24}$/.test(at[1])) return `"${at[1] || '(nothing)'}" after the @ isn't a full address. It should look like example.com.`;
  if (e.length > 254 || at[0].length > 64) return 'That email address is too long.';
  return null;
}
export function passwordProblem(password) {
  const p = String(password ?? '');
  if (p.length < 8) return `Passwords need at least 8 characters (that one has ${p.length}).`;
  if (p.length > 200) return 'Passwords can have at most 200 characters.';
  return null;
}

// Chat attachments: a picture key ends ".jpg"; a document key ends "/<its file name>".
export const DOC_TYPES = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', txt: 'text/plain; charset=utf-8' };
export const CHAT_KEY = /^chat\/[\w-]+\/\d+-[a-f0-9]+(\.jpg|\/[\w.-]{1,80}\.(pdf|docx?|pptx?|xlsx?|csv|txt))$/;
export const docName = (key) => (key && !key.endsWith('.jpg') ? key.slice(key.lastIndexOf('/') + 1) : null);
export const attachLabel = (key) => (docName(key) ? `📎 ${docName(key)}` : '📷 Photo');
// A file name made safe for a storage key, keeping its extension; null if it isn't a type we take.
export function safeDocName(name) {
  const ext = /\.([a-z]+)$/i.exec(String(name))?.[1]?.toLowerCase();
  if (!ext || !DOC_TYPES[ext]) return null;
  const base = String(name).slice(0, -ext.length - 1).normalize('NFKD').replace(/[^\w.-]+/g, '_').replace(/^[_.]+|_+$/g, '').slice(0, 60) || 'file';
  return `${base}.${ext}`;
}

// Smooth day/night helpers: pure functions of time, no dependencies.
// skyProgress: 0..1 through the day; night=0, dawn=0.25, day=0.5, dusk=0.75, night wraps to 1.
export function skyProgress(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 6) return (h / 6) * 0.25;
  if (h < 12) return 0.25 + ((h - 6) / 6) * 0.25;
  if (h < 18) return 0.5 + ((h - 12) / 6) * 0.25;
  return 0.75 + ((h - 18) / 6) * 0.25;
}

// lerpColor: linear interpolate between two #RRGGBB hex colors, t clamped to [0,1].
export function lerpColor(a, b, t) {
  t = Math.min(1, Math.max(0, t));
  const na = parseInt(a.slice(1, 7), 16);
  const nb = parseInt(b.slice(1, 7), 16);
  const f = (va, vb) => Math.max(0, Math.min(255, Math.round(va + (vb - va) * t))).toString(16).padStart(2, '0');
  return `#${f(na >> 16, nb >> 16)}${f((na >> 8) & 255, (nb >> 8) & 255)}${f(na & 255, nb & 255)}`;
}

// skyColor: interpolated sky fill color for a given weather and time-of-day progress.
const SKY_KEYFRAMES = {
  clear: ['#3a4280', '#f7e8c8', '#a8dcf5', '#f7b58a'],
  clouds: ['#2f3558', '#eadfd0', '#b9cad8', '#cfa092'],
  rain: ['#262b48', '#d0c8c8', '#92a6b8', '#9a8086'],
  snow: ['#363c62', '#e8e0d8', '#cdd8e4', '#c2aeb6'],
};
export function skyColor(weather, progress) {
  const k = SKY_KEYFRAMES[weather];
  const i = Math.floor(progress * 4) % 4;
  const t = (progress * 4) % 1;
  return lerpColor(k[i], k[(i + 1) % 4], t);
}

// tintAlpha: night-tint alpha; 0.0 at day progress (0.5), ~0.42 at night progress (0 or 1).
export function tintAlpha(progress) {
  const dist = Math.abs(progress - 0.5);
  return dist * 0.84;
}

// moonPhase: 0..1 lunar phase over ~29.53 days from a reference new moon (2000-01-06).
export function moonPhase(d = new Date()) {
  const ref = new Date(2000, 0, 6);
  const days = (d - ref) / (1000 * 60 * 60 * 24);
  const cycle = 29.53058867;
  return ((days / cycle) % 1 + 1) % 1;
}

// nightBrightness: 0..1 night brightness modifier; 0.4 at new moon (0/1), 1.0 at full moon (0.5).
export function nightBrightness(phase) {
  return 0.7 - 0.3 * Math.cos(Math.PI * 2 * phase);
}

// weatherIntensity: current weather ramp value, managed by the transition scheduler in src/main.ts.
export function weatherIntensity() {
  return 1;
}
