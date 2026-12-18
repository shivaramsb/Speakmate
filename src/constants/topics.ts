import type { Level } from '@/constants/levels';

// Conversation prompts shown during calls. Both people in a call see the same card.
// Keep each list under 256 items (the card number is sent as a single byte).
export const TOPICS: Record<Level, readonly string[]> = {
  beginner: [
    'Introduce yourself: your name, where you live, and what you do.',
    'What is your favorite food? How do you make it?',
    'Tell me about your family.',
    'What do you do on weekends?',
    'What is your favorite season, and why?',
    'Describe your home or your room.',
    'What did you eat for breakfast today?',
    'Do you have a pet? Would you like one?',
    'What is your favorite movie or TV show?',
    'Tell me about your best friend.',
    'What is the weather like where you are today?',
    'What time do you wake up? Describe your morning.',
    'What is your favorite place in your city?',
    'Do you like sports? Which ones?',
    'What music do you like to listen to?',
    'What is your favorite festival or holiday?',
    'What did you do yesterday?',
    'What is something you can cook?',
    'Where would you like to go on holiday?',
    'What is your favorite color, and why?',
    'Tell me about your school or job.',
    'What do you like to do in the evening?',
    'What is your favorite fruit or vegetable?',
    'Do you prefer tea or coffee? Why?',
    'Why do you want to learn English?',
  ],
  intermediate: [
    'What is the best trip you have ever taken? What happened?',
    'Describe a skill you learned recently. How did you learn it?',
    'What is a movie or book that changed how you think?',
    'Would you rather live in a big city or a small town? Why?',
    'Talk about a challenge you faced and how you solved it.',
    'What job would you love to do if money was not important?',
    'How has your city changed in the last ten years?',
    'What is a habit you want to start or stop?',
    'Describe a teacher or person who inspired you.',
    'What do you think about working from home?',
    'What is the most useful app on your phone? Why?',
    'Talk about a funny or embarrassing moment.',
    'How do you deal with stress?',
    'What traditions does your family have?',
    'If you could learn any language other than English, which one? Why?',
    'What is something people often misunderstand about your country?',
    'Describe your perfect day from morning to night.',
    'What makes a good friend?',
    'Do you prefer shopping online or in stores? Why?',
    'What goal do you want to reach in the next five years?',
    'What is a food from another country you love?',
    'How do you usually spend your money: saving or enjoying?',
    'What is the best advice anyone has given you?',
    'Talk about a place you want to visit and what you would do there.',
    'How do you practice English outside of this app?',
  ],
  advanced: [
    'Should social media have age limits? Why or why not?',
    'Will AI create more jobs than it destroys? Defend your view.',
    'Is it better to be a specialist or a generalist in your career?',
    'What would you change about the education system in your country?',
    'Is remote work good or bad for society in the long run?',
    'Should rich countries do more to fight climate change than poor ones?',
    'Would you rather have more time or more money? Convince me.',
    'Is it ever acceptable to lie? Give examples.',
    'What is the biggest problem young people face today?',
    'Should university education be free for everyone?',
    'How does the language you speak shape the way you think?',
    'Is it better to rent or to buy a home? Argue one side.',
    'What makes a leader truly great? Give a real example.',
    'Should governments tax unhealthy food like sugar and junk food?',
    'Are we too dependent on our smartphones? What should change?',
    'What invention of the last 50 years has had the biggest impact?',
    'Should voting be compulsory? Discuss both sides.',
    'Is success mostly hard work or mostly luck?',
    'What will cities look like in 2050?',
    'Should people be allowed to stay anonymous online?',
    'Is globalization making cultures more similar or more connected?',
    'What responsibility do celebrities have to their fans?',
    'Should space exploration be a priority when problems on Earth remain?',
    'Is it better to follow your passion or follow the money?',
    'Describe a belief you changed your mind about, and what changed it.',
  ],
};

/** The same shuffled card order for everyone in a call, derived from the match id. */
export function topicOrder(level: Level, seed: string): number[] {
  // FNV-1a hash of the seed, then a mulberry32 random generator.
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const order = TOPICS[level].map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
