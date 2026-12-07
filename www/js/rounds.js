// Botcha round bank.
// Each round: a topic, three human messages (h) and one AI message (a).
// PROTOTYPE CONTENT: these were all written for testing. Before launch, replace the
// "h" lines with real messages from real people (Fool mode submissions, with consent).
window.BOTCHA_ROUNDS = [
  { t: "Delhi Metro", h: [
    "bhai metro ka AC band hai aur koi chole kha raha hai. pray for me",
    "rajiv chowk at 6pm is not a station it's a test of character",
    "aunty took my seat by saying 'beta you're young'. i am 31"],
    a: "Just experienced the vibrant energy of the Delhi Metro! A true testament to India's growing infrastructure. 🚇✨" },
  { t: "Monday at work", h: [
    "standup call started at 10. it's 10:47. we have discussed nothing. i have aged",
    "manager: 'quick call?' me: *writes resignation letter in head*",
    "why does the office AC have only two settings: antarctica and off"],
    a: "Mondays are a fresh opportunity to set intentions and tackle goals with renewed energy! Let's make this week count. 💼" },
  { t: "Cricket night", h: [
    "india needs 12 off 6 and my dad has started praying to the TV",
    "bro i left the room for one ball and we lost a wicket. i'm never leaving again",
    "commentator said 'what a shot' and the ball got caught. ok uncle"],
    a: "What an electrifying finish! Cricket truly brings the nation together like nothing else. 🏏🇮🇳" },
  { t: "Mom texts", h: [
    "mom: call me. me: what happened. mom: nothing, why can't i call my own son",
    "my mom sends good morning flowers to the family group at 5:02 am. every day. never late once",
    "mumma asked if i've eaten. i said yes. she asked what. i panicked and said 'food'"],
    a: "Nothing compares to a mother's love — her daily check-ins are a beautiful reminder that someone always cares. ❤️" },
  { t: "Food delivery", h: [
    "ordered biryani at 9pm. it's 10:15. app says 'arriving in 2 min' for 40 minutes now",
    "the restaurant wrote 'extra spicy as requested'. i did not request. i'm crying",
    "delivery guy called me 'sir' twice and said 'enjoy your meal sir'... i'm 19 and eating maggi"],
    a: "Ordered dinner tonight and it arrived hot and fresh! So grateful for the convenience of modern food delivery. 🍛" },
  { t: "Exam season", h: [
    "studied for 6 hours. remembered 1 thing. it was the wifi password",
    "the question paper was from a different syllabus i swear on everything",
    "me at 2am: i'll wake up at 5 and revise. me at 5am: no"],
    a: "Exam season can be stressful, but remember: consistent preparation and a positive mindset are the keys to success! 📚" },
  { t: "Mumbai rain", h: [
    "it rained for 10 minutes and andheri subway is a swimming pool again",
    "bought a new umbrella. it survived exactly one wind",
    "chai + pakode + rain + no plans. this is the dream"],
    a: "There's something magical about the first monsoon rain — the smell of wet earth and the city coming alive. 🌧️" },
  { t: "Wedding season", h: [
    "third wedding this month. my shagun budget is now negative",
    "aunty asked when i'm getting married. at a funeral.",
    "dj played kala chashma four times. nobody complained"],
    a: "weddings in india are honestly so wholesome, the music, the food, the family time, it's all just such a vibe ✨" },
  { t: "The gym", h: [
    "joined the gym jan 1. went jan 1.",
    "the gym uncle who only does bicep curls and talks politics is back",
    "leg day. i'm typing this from the floor"],
    a: "Consistency is the real secret to fitness. Show up, put in the work, and trust the process! 💪" },
  { t: "Dating apps", h: [
    "matched with someone. she asked my rashi. conversation over",
    "his bio said 'looking for my partner in crime'. sir this is tinder in lucknow",
    "we talked for 3 weeks then he said 'hey stranger'"],
    a: "Dating apps can feel overwhelming, but staying authentic and open-minded can lead to genuine connections. 💕" },
  { t: "Bangalore traffic", h: [
    "left home at 8. reached office at 9:40. office is 6 km away",
    "the auto driver said 'meter? what meter'",
    "silk board junction has seen more of my life than my parents"],
    a: "Bangalore traffic is a challenge, but it also gives us time to reflect, listen to podcasts, and plan the day ahead. 🚗" },
  { t: "Summer", h: [
    "power cut in 46 degrees. the inverter keeps beeping like it's mocking me",
    "my cooler makes more noise than air",
    "slept on the floor because it's one degree colder there. science"],
    a: "lowkey summer afternoons hit different, mango, cold water and a nap. honestly the simple joys are the best ones" },
  { t: "Train journeys", h: [
    "tatkal booking opened at 10:00:00. waitlisted at 10:00:02",
    "the uncle on the upper berth has been eating since bhopal",
    "train is 3 hours late and the chaiwala is now my best friend"],
    a: "Indian train journeys are a beautiful tapestry of cultures, conversations, and unforgettable scenic views. 🚆" },
  { t: "Group chats", h: [
    "family group today: 1 forward, 3 good mornings, 1 fight about politics. normal",
    "added to 'goa trip 2026' group. 40 messages. zero dates decided",
    "someone left the group and everyone is pretending they didn't see"],
    a: "Group chats are such a great way to stay connected with friends and family, no matter the distance! 📱" },
  { t: "Payday", h: [
    "salary credited 9:00am. emi debited 9:01am. it was nice meeting you",
    "hr said 'we're a family'. family doesn't do appraisals like this",
    "my bank sent a 'low balance' alert and honestly i felt seen"],
    a: "payday feels amazing for like a day, then it's back to budgeting lol. still, small wins matter!" },
  { t: "Phones", h: [
    "phone at 4% lasted 3 more hours. at 40% it dies in 10 minutes. explain",
    "my screen cracked in the exact shape of my will to live",
    "dad holds the phone at full arm's length and still says 'font is small'"],
    a: "Our smartphones have become an essential part of daily life, keeping us connected, informed, and entertained. 📲" },
  { t: "Cooking", h: [
    "recipe said 'add salt to taste'. tasted. still no idea",
    "made dal for the first time. mom asked 'what is this'. me: dal. mom: no",
    "burnt the maggi. how. it's 2 minutes."],
    a: "There's nothing quite like a home-cooked meal made with love — it nourishes both body and soul. 🍲" },
  { t: "Diwali", h: [
    "diwali cleaning found 4 old phones, 11 chargers and zero answers",
    "sweets box arrived. it's soan papdi. the cycle continues",
    "neighbour's crackers started at 6pm. my dog has filed a complaint"],
    a: "Diwali is a festival of lights, love, and togetherness — a time to celebrate the victory of good over evil. 🪔" },
  { t: "WiFi", h: [
    "wifi guy said 'kal aayega'. that was in march",
    "wifi works perfectly until you have an online interview",
    "neighbour changed their wifi password. friendship over"],
    a: "nothing tests your patience like slow wifi during a deadline. deep breaths, it'll be okay haha" },
  { t: "College", h: [
    "attendance 74.9%. professor said 'rules are rules'",
    "group project: 4 members, 1 worked. it was not me. i am grateful",
    "canteen samosa price went up by 2 rupees and we are protesting"],
    a: "College is about so much more than academics — it's where lifelong friendships and memories are made. 🎓" }
];
