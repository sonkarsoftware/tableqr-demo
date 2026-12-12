/* ---------------------------------------------------------------
   TableQR — restaurant configuration
   Everything a restaurant needs lives in this one file.
   Add a restaurant = add an object. Add a dish = add one row.
   Row format:
   [id, name, veg(1/0), price, image, description, tags, prepMins]
   tags: b=bestseller  c=chef's pick  s=spicy  n=new
----------------------------------------------------------------*/

const CUISINES = {
  chinese: "Chinese",
  korean: "Korean",
  japanese: "Japanese",
  italian: "Italian",
  snacks: "Snacks",
  drinks: "Drinks",
};

const DEMO_CATEGORIES = [
  { id: "momos",    name: "Momos & Dimsum",    cuisine: "chinese" },
  { id: "starters", name: "Chinese Starters",  cuisine: "chinese" },
  { id: "noodles",  name: "Noodles",           cuisine: "chinese" },
  { id: "rice",     name: "Fried Rice",        cuisine: "chinese" },
  { id: "special",  name: "Rice & Special",    cuisine: "chinese" },
  { id: "korean",   name: "Korean Special",    cuisine: "korean"  },
  { id: "japanese", name: "Japanese Special",  cuisine: "japanese"},
  { id: "bao",      name: "Bao Special",       cuisine: "korean"  },
  { id: "pizza",    name: "Pizza",             cuisine: "italian" },
  { id: "pasta",    name: "Pasta",             cuisine: "italian" },
  { id: "burgers",  name: "Burgers",           cuisine: "snacks"  },
  { id: "sandwich", name: "Sandwich",          cuisine: "snacks"  },
  { id: "bread",    name: "Garlic Bread",      cuisine: "italian" },
  { id: "sides",    name: "Sides",             cuisine: "snacks"  },
  { id: "mojito",   name: "Mojito & Mocktails",cuisine: "drinks"  },
  { id: "bev",      name: "Beverages",         cuisine: "drinks"  },
  { id: "tea",      name: "Tea Special",       cuisine: "drinks"  },
];

const DEMO_ITEMS = {
  momos: [
    ["veg-momos", "Veg Momos", 1, 90, "veg-momos", "Eight steamed dumplings stuffed with cabbage, carrot and spring onion.", "b", 12],
    ["corn-cheese-momos", "Veg Corn Cheese Momos", 1, 110, "paneer-momo", "Sweet corn and melted cheese in a soft steamed wrapper.", "", 12],
    ["paneer-momos", "Veg Paneer Momos", 1, 110, "chilli-momos", "Crumbled paneer with ginger and green chilli, steamed fresh.", "", 12],
    ["kurkure-momos", "Veg Kurkure Momos", 1, 120, "kurkure-momos", "Veg momos rolled in crumb and deep fried till crackling.", "b", 15],
    ["fried-momos", "Veg Fried Momos", 1, 110, "fried-momos", "Steamed first, then pan fried golden on both sides.", "", 14],
    ["fried-paneer-momos", "Veg Fried Paneer Momos", 1, 130, "gyoza", "Paneer momos crisped in the pan, served with red chutney.", "", 14],
    ["cristal-dimsum", "Cristal Dimsum", 1, 120, "dimsum", "Translucent crystal skin over a crunchy vegetable filling.", "c", 14],
    ["garlic-dimsum", "Garlic Dimsum", 1, 120, "veg-momos", "Steamed dimsum tossed in toasted garlic and chilli oil.", "", 14],
    ["veg-gyoza", "Veg Gyoza", 1, 130, "gyoza", "Japanese style half moons, pan seared, soy dipping sauce.", "n", 15],
    ["chilli-momos", "Chilli Momos", 1, 120, "chilli-momos", "Fried momos tossed with capsicum, onion and chilli sauce.", "s", 15],
    ["chicken-momos", "Chicken Momos", 0, 140, "chicken-momos", "Minced chicken, ginger and coriander, steamed to order.", "b", 14],
    ["chicken-fried-momos", "Chicken Fried Momos", 0, 150, "fried-momos", "Chicken momos pan fried till the base turns golden.", "", 15],
    ["chicken-kurkure-momos", "Chicken Kurkure Momos", 0, 160, "kurkure-momos", "Crumb coated chicken momos, crisp outside and juicy inside.", "", 16],
  ],
  starters: [
    ["chilli-potato", "Chilli Potato", 1, 120, "chilli-potato", "Potato fingers fried crisp and tossed in schezwan sauce.", "b", 12],
    ["honey-chilli-potato", "Honey Chilli Potato", 1, 130, "chilli-potato", "Sweet and spicy glaze with sesame over crisp potato.", "b", 12],
    ["chilli-paneer-dry", "Chilli Paneer Dry", 1, 140, "chilli-paneer", "Paneer cubes wok tossed with capsicum, onion and soy.", "", 14],
    ["honey-chilli-paneer", "Honey Chilli Paneer", 1, 150, "chilli-paneer", "Paneer in a sticky honey chilli glaze, finished with sesame.", "c", 14],
    ["chilli-paneer-gravy", "Chilli Paneer Gravy", 1, 150, "chilli-paneer", "The same paneer in a thick chilli gravy. Good with rice.", "", 15],
    ["crispy-chilli-mushroom", "Crispy Chilli Mushroom", 1, 160, "chilli-mushroom", "Button mushrooms battered, fried and tossed in chilli sauce.", "", 15],
    ["crispy-chilli-lotus", "Crispy Chilli Lotus Stem", 1, 160, "lotus-stem", "Thin lotus stem chips with garlic, chilli and spring onion.", "c", 16],
    ["crispy-honey-lotus", "Crispy Honey Chilli Lotus Stem", 1, 170, "lotus-stem", "Lotus stem crisps in a honey chilli glaze. Sweet, hot, crunchy.", "", 16],
    ["manchurian-gravy", "Chilli Manchurian Gravy", 1, 160, "manchurian", "Vegetable balls simmered in a garlic manchurian gravy.", "", 15],
    ["manchurian-dry", "Chilli Manchurian Dry", 1, 150, "manchurian", "Dry tossed manchurian balls with onion and capsicum.", "b", 14],
    ["crispy-baby-corn", "Crispy Baby Corn", 1, 170, "baby-corn", "Baby corn in a light batter with chilli and curry leaf.", "", 14],
    ["crispy-salt-pepper", "Crispy Salt & Pepper", 1, 150, "salt-pepper", "Mixed vegetables fried and tossed with crushed pepper and salt.", "", 13],
    ["cigar-spring-roll", "Cigar Spring Roll", 1, 160, "spring-roll", "Thin rolls packed with noodles and vegetables, cut and fried.", "", 14],
    ["chilli-chicken", "Chilli Chicken", 0, 180, "chilli-chicken", "Boneless chicken tossed with onion, capsicum and green chilli.", "b", 16],
    ["honey-chilli-chicken", "Honey Chilli Chicken", 0, 190, "korean-wings", "Fried chicken in a honey chilli glaze with toasted sesame.", "", 16],
    ["chicken-65", "Chicken 65", 0, 190, "chicken-65", "South Indian style fried chicken with curry leaf and chilli.", "c", 16],
    ["chicken-lollipop", "Chicken Lollipop", 0, 200, "chicken-lollipop", "Six frenched wings, marinated and fried, served with dip.", "b", 18],
    ["chicken-wings", "Chicken Wings", 0, 190, "chicken-wings", "Whole wings fried and tossed in a hot buffalo sauce.", "s", 18],
    ["korean-chicken-wings-s", "Korean Chicken Wings", 0, 200, "korean-wings", "Double fried wings in a gochujang glaze. Sticky and hot.", "n", 18],
    ["kung-pao-chicken", "Kung Pao Chicken", 0, 200, "kung-pao", "Diced chicken with peanuts, dried chilli and spring onion.", "", 17],
    ["kfc-chicken", "KFC Chicken", 0, 200, "kfc-chicken", "Buttermilk marinated chicken in a crisp seasoned crust.", "", 18],
    ["dragon-chicken", "Dragon Chicken", 0, 210, "dragon-chicken", "Chicken strips in a sweet, tangy dragon sauce with cashew.", "", 17],
    ["prawn-chilli", "Prawn Chilli", 0, 230, "prawn-chilli", "Prawns wok tossed with garlic, capsicum and chilli paste.", "c", 18],
    ["fish-chilli", "Fish Chilli", 0, 220, "fish-chilli", "Boneless fish fried and finished in a chilli garlic sauce.", "", 18],
  ],
  noodles: [
    ["veg-hakka-noodles", "Veg Hakka Noodles", 1, 120, "hakka-noodles", "Thin noodles tossed with shredded cabbage, carrot and beans.", "b", 12],
    ["chilli-garlic-noodles", "Chilli Garlic Noodles", 1, 130, "chilli-garlic-noodles", "Noodles in a chilli garlic oil with plenty of spring onion.", "s", 12],
    ["schezwan-noodles", "Schezwan Noodles", 1, 140, "schezwan-noodles", "Hot schezwan sauce, fried garlic and crunchy vegetables.", "s", 12],
    ["singapuri-noodles", "Singapuri Noodles", 1, 150, "singapuri-noodles", "Fine rice noodles with curry powder, egg free and light.", "", 13],
    ["chicken-hakka-noodles", "Chicken Hakka Noodles", 0, 170, "chicken-noodles", "Hakka noodles tossed with shredded chicken and vegetables.", "b", 14],
    ["egg-noodles", "Egg Noodles", 0, 140, "egg-noodles", "Noodles scrambled through egg with soy and pepper.", "", 12],
    ["spicy-chicken-noodles", "Spicy Chicken Noodles", 0, 180, "schezwan-noodles", "Chicken noodles turned up with green chilli and pepper.", "s", 14],
    ["chicken-kolkata-noodles", "Chicken Kolkata Noodles", 0, 180, "chicken-noodles", "Street style noodles, slightly sweet, with egg and chicken.", "c", 14],
    ["schezwan-chicken-noodles", "Schezwan Chicken Noodles", 0, 190, "chilli-garlic-noodles", "Schezwan sauce, chicken and fried garlic. The hottest one.", "s", 14],
    ["chilli-garlic-chicken-noodles", "Chilli Garlic Chicken Noodles", 0, 190, "egg-noodles", "Chilli garlic noodles with chicken strips and spring onion.", "", 14],
  ],
  rice: [
    ["veg-fried-rice", "Veg Fried Rice", 1, 110, "veg-fried-rice", "Long grain rice wok fried with mixed vegetables and soy.", "b", 12],
    ["veg-paneer-fried-rice", "Veg Paneer Fried Rice", 1, 130, "paneer-fried-rice", "Fried rice with cubes of pan tossed paneer.", "", 13],
    ["veg-manchurian-fried-rice", "Veg Manchurian Fried Rice", 1, 140, "manchurian-fried-rice", "Fried rice served with manchurian balls in gravy.", "c", 15],
    ["chicken-fried-rice", "Chicken Fried Rice", 0, 160, "chicken-fried-rice", "Shredded chicken, spring onion and rice, high flame wok.", "b", 14],
    ["egg-fried-rice", "Egg Fried Rice", 0, 150, "egg-fried-rice", "Rice fried through beaten egg with pepper and soy.", "", 12],
    ["chicken-chilli-fried-rice", "Chicken Chilli Fried Rice", 0, 170, "american-fried-rice", "Chicken fried rice with chilli sauce and extra garlic.", "s", 14],
  ],
  special: [
    ["thai-rice", "Thai Rice", 1, 180, "thai-rice", "Thai style rice with sweet chilli, basil and crunchy veg.", "n", 16],
    ["american-fried-rice", "American Fried Rice", 0, 180, "american-fried-rice", "Fried rice topped with a fried egg and crisp chicken.", "c", 16],
  ],
  korean: [
    ["korean-chicken-wings", "Korean Chicken Wings", 0, 200, "korean-wings", "Twice fried wings coated in a sweet gochujang glaze.", "b", 18],
    ["korean-chicken-bao-k", "Korean Chicken Bao", 0, 200, "chicken-bao", "Steamed bun, fried chicken, slaw and Korean chilli mayo.", "n", 15],
    ["korean-cheese-corn-dog", "Korean Cheese Corn Dog", 1, 180, "corn-dog", "Mozzarella on a stick, crumbed and fried, sugar dusted.", "b", 14],
  ],
  japanese: [
    ["cheese-corn-takoyaki", "Cheese Corn Takoyaki", 1, 180, "takoyaki", "Soft batter balls with corn and cheese, sauce and mayo.", "n", 15],
    ["mushroom-takoyaki", "Mushroom Cheese Corn Takoyaki", 1, 190, "takoyaki", "Takoyaki with mushroom, corn and cheese inside.", "", 15],
    ["chicken-ramen", "Chicken Ramen Noodles", 0, 170, "ramen", "Noodles in chicken broth with egg, greens and chilli oil.", "c", 16],
    ["chicken-thukpa", "Chicken Thukpa", 0, 170, "thukpa", "Himalayan noodle soup with chicken and vegetables.", "", 16],
  ],
  bao: [
    ["mushroom-bao", "Mushroom Bao", 1, 140, "bao", "Steamed bun filled with peppered mushroom and slaw.", "", 14],
    ["paneer-bao", "Paneer Bao", 1, 150, "bao", "Soft bao with chilli paneer, cucumber and mayo.", "", 14],
    ["korean-chicken-bao", "Korean Chicken Bao", 0, 180, "chicken-bao", "Fried chicken bao with gochujang mayo and spring onion.", "b", 15],
  ],
  pizza: [
    ["cheese-margherita", "Cheese Margherita Pizza", 1, 199, "margherita", "Hand stretched base, tomato sauce and a lot of mozzarella.", "b", 18],
    ["paneer-tikka-pizza", "Paneer Tikka Pizza", 1, 249, "paneer-pizza", "Tandoori paneer, onion and capsicum on a cheese base.", "b", 20],
    ["mushroom-corn-pizza", "Mushroom Cheese Corn Pizza", 1, 249, "mushroom-pizza", "Mushroom, sweet corn and extra cheese. No onion.", "", 20],
    ["chicken-tikka-pizza", "Chicken Tikka Pizza", 0, 279, "chicken-pizza", "Chicken tikka chunks, onion and coriander on mozzarella.", "c", 20],
    ["peri-peri-chicken-pizza", "Peri Peri Chicken Pizza", 0, 299, "chicken-pizza", "Peri peri chicken with capsicum and a chilli drizzle.", "s", 20],
  ],
  pasta: [
    ["white-sauce-pasta", "White Sauce Pasta", 1, 180, "white-pasta", "Penne in a creamy white sauce with herbs and parmesan.", "b", 15],
    ["red-sauce-pasta", "Red Sauce Pasta", 1, 170, "red-pasta", "Penne in a tangy tomato basil sauce with chilli flakes.", "", 15],
    ["white-sauce-chicken-pasta", "White Sauce Chicken Pasta", 0, 220, "chicken-pasta", "Creamy white sauce pasta with grilled chicken strips.", "c", 17],
    ["red-sauce-chicken-pasta", "Red Sauce Chicken Pasta", 0, 210, "red-pasta", "Tomato sauce pasta with chicken and a hit of garlic.", "", 17],
  ],
  burgers: [
    ["classic-veg-burger", "Classic Veg Burger", 1, 69, "veg-burger", "Crisp veg patty, lettuce, onion and burger sauce.", "b", 10],
    ["veg-cheese-burger", "Veg Cheese Burger", 1, 89, "cheese-burger", "The classic with a slice of cheddar melted over the patty.", "", 10],
    ["crispy-chicken-burger", "Crispy Chicken Burger", 0, 120, "chicken-burger", "Fried chicken fillet, slaw and mayo in a sesame bun.", "b", 12],
  ],
  sandwich: [
    ["veg-sandwich", "Veg Sandwich", 1, 90, "veg-sandwich", "Grilled sandwich with vegetables, cheese and green chutney.", "", 10],
    ["chicken-sandwich", "Chicken Sandwich", 0, 120, "chicken-sandwich", "Grilled sandwich with shredded chicken and pepper mayo.", "", 12],
  ],
  bread: [
    ["cheese-garlic-bread", "Cheese Garlic Bread", 1, 130, "garlic-bread", "Garlic butter bread baked under a blanket of cheese.", "b", 12],
  ],
  sides: [
    ["french-fries", "French Fries", 1, 99, "french-fries", "Salted fries, fried twice, served with ketchup.", "b", 8],
    ["peri-peri-fries", "Peri Peri Fries", 1, 109, "peri-fries", "Fries dusted with peri peri masala. Properly spicy.", "s", 8],
  ],
  mojito: [
    ["virgin-mojito", "Virgin Mojito", 1, 69, "mojito", "Lime, mint and soda over crushed ice. No alcohol.", "b", 5],
    ["mint-mojito", "Mint Mojito", 1, 69, "mint-mojito", "Extra mint, muddled hard, with lime and soda.", "", 5],
    ["pulse-mojito", "Pulse Mojito", 1, 69, "pulse-mojito", "Raw mango and black salt kick, the Pulse candy one.", "n", 5],
    ["strawberry-mojito", "Strawberry Mojito", 1, 69, "strawberry-mojito", "Crushed strawberry with mint, lime and soda.", "", 5],
  ],
  bev: [
    ["cold-coffee", "Cold Coffee", 1, 79, "cold-coffee", "Thick blended cold coffee with milk and ice.", "b", 6],
    ["cappuccino", "Cappuccino", 1, 70, "cappuccino", "Single shot with steamed milk and a deep foam.", "", 5],
    ["black-coffee", "Black Coffee", 1, 49, "black-coffee", "Hot black coffee, no milk. Sugar on the side.", "", 4],
  ],
  tea: [
    ["masala-tea", "Masala Tea", 1, 30, "masala-tea", "Cutting chai boiled with ginger, cardamom and clove.", "b", 6],
    ["mint-tea", "Mint Tea", 1, 30, "mint-tea", "Light tea infused with fresh mint leaves.", "", 6],
  ],
};

/* Second restaurant: proves the same software runs any menu, any brand. */
const BREW_CATEGORIES = [
  { id: "bcoffee",  name: "Coffee",      cuisine: "drinks" },
  { id: "bbakes",   name: "Fresh Bakes", cuisine: "snacks" },
  { id: "bplates",  name: "All Day Plates", cuisine: "italian" },
];

const BREW_ITEMS = {
  bcoffee: [
    ["b-cappuccino", "Cappuccino", 1, 140, "cappuccino", "House blend, steamed milk, dense foam. Served in ceramic.", "b", 5],
    ["b-cold-brew", "Cold Brew", 1, 180, "cold-coffee", "Steeped eighteen hours, poured over a single large cube.", "c", 4],
    ["b-black", "Filter Black", 1, 110, "black-coffee", "South Indian filter decoction, no milk, served hot.", "", 4],
    ["b-chai", "Masala Chai", 1, 80, "masala-tea", "Assam leaf boiled with ginger and green cardamom.", "b", 6],
  ],
  bbakes: [
    ["b-garlic", "Cheese Garlic Bread", 1, 160, "garlic-bread", "Sourdough, garlic butter, aged cheddar, baked to order.", "b", 12],
    ["b-sandwich", "Grilled Veg Sandwich", 1, 150, "veg-sandwich", "Grilled vegetables, pesto and cheese on multigrain.", "", 10],
  ],
  bplates: [
    ["b-pasta", "Alfredo Pasta", 1, 240, "white-pasta", "Penne in cream and parmesan, cracked pepper on top.", "b", 16],
    ["b-pizza", "Margherita", 1, 260, "margherita", "Thin base, San Marzano tomato, buffalo mozzarella, basil.", "c", 18],
    ["b-fries", "Peri Peri Fries", 1, 130, "peri-fries", "Skin on fries with peri peri salt and garlic aioli.", "", 8],
  ],
};

/* Extra photos and short clips for a dish, on top of its main picture.
   Give the file name as it sits in images/. A .mp4 or .webm plays muted on a
   loop; anything else is shown as a photo. A dish left out of this list simply
   has the one picture, so you only add a line here when you have more to show. */
const EXTRA_MEDIA = {
  "veg-momos": ["veg-momos-2.jpg", "veg-momos.mp4"],
  "chicken-momos": ["chicken-momos-2.jpg", "chicken-momos-3.jpg"],
  "chilli-potato": ["chilli-potato-2.jpg"],
  "chilli-chicken": ["chilli-chicken-2.jpg", "chilli-chicken.mp4"],
  "chicken-lollipop": ["chicken-lollipop-2.jpg", "chicken-lollipop-3.jpg"],
  "chicken-fried-rice": ["chicken-fried-rice-2.jpg"],
  "korean-chicken-wings": ["korean-chicken-wings-2.jpg", "korean-chicken-wings.mp4"],
  "chicken-ramen": ["chicken-ramen-2.jpg"],
  "cheese-margherita": ["cheese-margherita-2.jpg", "cheese-margherita-3.jpg",
    "cheese-margherita.mp4"],
  "classic-veg-burger": ["classic-veg-burger-2.jpg"],
  "virgin-mojito": ["virgin-mojito-2.jpg", "virgin-mojito.mp4"],
  "cold-coffee": ["cold-coffee-2.jpg"],
  "masala-tea": ["masala-tea-2.jpg", "masala-tea-3.jpg", "masala-tea.mp4"],
};

function mediaFor(row) {
  const list = [{ src: "images/" + row[4] + ".jpg", video: false }];
  (EXTRA_MEDIA[row[0]] || []).forEach((f) => {
    list.push({ src: "images/" + f, video: /\.(mp4|webm)$/i.test(f) });
  });
  return list;
}

function buildItems(catMap, categories) {
  const out = [];
  categories.forEach((cat) => {
    (catMap[cat.id] || []).forEach((row, i) => {
      out.push({
        id: row[0], name: row[1], veg: !!row[2], price: row[3],
        img: "images/" + row[4] + ".jpg", media: mediaFor(row), desc: row[5],
        tags: row[6] ? row[6].split("") : [], prep: row[7],
        cat: cat.id, cuisine: cat.cuisine, available: true, order: i,
      });
    });
  });
  return out;
}

const RESTAURANTS = [
  {
    /* The default is our own demo restaurant, so a build with nothing typed
       into Setup carries no other business's name, address or number. */
    id: "sonkar",
    name: "Sonkar Kitchen",
    legalName: "Sonkar Kitchen & Cafe",
    tagline: "Fresh from our kitchen",
    address: "Station Road, Bhadohi, Uttar Pradesh",
    phone: "+91 81150 43815",
    hero: "images/hero.jpg",
    currency: "₹",
    taxPercent: 5,
    taxLabel: "GST 5%",
    onlinePayment: false,
    tableCount: 10,
    openHours: "11:00 am – 11:00 pm",
    accent: "#E8B65A",
    accentDeep: "#C8923B",
    categories: DEMO_CATEGORIES,
    items: buildItems(DEMO_ITEMS, DEMO_CATEGORIES),
    /* Demo sign-in only. A real build checks these on the server and never
       ships a PIN in a file the browser can read. */
    staff: [
      { role: "counter", name: "Counter", pin: "1234" },
      { role: "kitchen", name: "Kitchen", pin: "4321" },
      { role: "admin", name: "Admin", pin: "6789" },
    ],
  },
  {
    id: "brew",
    name: "Brew & Bite",
    legalName: "Brew & Bite Coffee House",
    tagline: "Slow coffee, all day",
    address: "Station Road, Varanasi",
    phone: "9000000000",
    hero: "images/cappuccino.jpg",
    currency: "₹",
    taxPercent: 5,
    taxLabel: "GST 5%",
    onlinePayment: false,
    tableCount: 6,
    openHours: "8:00 am – 10:00 pm",
    accent: "#8FC9A8",
    accentDeep: "#5E9C79",
    categories: BREW_CATEGORIES,
    items: buildItems(BREW_ITEMS, BREW_CATEGORIES),
    staff: [
      { role: "counter", name: "Counter", pin: "1234" },
      { role: "kitchen", name: "Kitchen", pin: "4321" },
      { role: "admin", name: "Admin", pin: "6789" },
    ],
  },
];

/* Printed on every table QR card, so whoever picks one up knows who built it.
   Change it here, or from Setup if you are handing the demo to someone. */
const BRAND = {
  name: "Sonkar Software & Services",
  site: "www.sonkarsoftware.com",
};

const TAG_LABEL = { b: "Bestseller", c: "Chef's pick", s: "Spicy", n: "New" };
