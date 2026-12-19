const HINDI_CITY_MAP: Record<string, string> = {
  'नई दिल्ली': 'New Delhi',
  दिल्ली: 'Delhi',
  मुंबई: 'Mumbai',
  बंबई: 'Mumbai',
  बेंगलुरु: 'Bengaluru',
  बैंगलोर: 'Bengaluru',
  कोलकाता: 'Kolkata',
  कलकत्ता: 'Kolkata',
  गोरखपुर: 'Gorakhpur',
  बरगदवा: 'Bargadwa',
  बरगतवा: 'Bargadwa',
  लखनऊ: 'Lucknow',
  जयपुर: 'Jaipur',
  पटना: 'Patna',
  वाराणसी: 'Varanasi',
  बनारस: 'Varanasi',
  नोएडा: 'Noida',
  गुरुग्राम: 'Gurugram',
  गुड़गांव: 'Gurugram',
  चंडीगढ़: 'Chandigarh',
  हैदराबाद: 'Hyderabad',
  चेन्नई: 'Chennai',
  पुणे: 'Pune',
  अहमदाबाद: 'Ahmedabad',
  सूरत: 'Surat',
  कानपुर: 'Kanpur',
  आगरा: 'Agra',
  इंदौर: 'Indore',
  भोपाल: 'Bhopal',
  प्रयागराज: 'Prayagraj',
  अमृतसर: 'Amritsar',
  देहरादून: 'Dehradun',
  रांची: 'Ranchi',
  गुवाहाटी: 'Guwahati',
  लंदन: 'London',
  पेरिस: 'Paris',
  टोक्यो: 'Tokyo',
  दुबई: 'Dubai',
  न्यूयॉर्क: 'New York',
  बर्गामा: 'Bergama',
};

const STOPWORDS = new Set([
  'the', 'a', 'an', 'my', 'our', 'your', 'their', 'this', 'that', 'these', 'those',
  'today', 'tonight', 'tomorrow', 'yesterday', 'now', 'currently', 'present',
  'morning', 'afternoon', 'evening', 'night', 'midnight', 'noon',
  'winter', 'summer', 'spring', 'autumn', 'christmas', 'holiday', 'weekend', 'week', 'day', 'days', 'month',
  'weather', 'forecast', 'aqi', 'pm2.5', 'pm25', 'pm10', 'air', 'quality', 'pollution', 'smog', 'haze',
  'temperature', 'temp', 'rain', 'humidity', 'wind', 'climate', 'conditions', 'condition', 'trend', 'trends',
  'kid', 'kids', 'child', 'children', 'baby', 'toddler', 'son', 'daughter', 'elder', 'elders', 'elderly',
  'senior', 'seniors', 'grandparent', 'grandparents', 'parent', 'parents', 'family', 'people', 'adults',
  'walk', 'walking', 'run', 'running', 'jog', 'jogging', 'cycle', 'cycling', 'exercise', 'sport', 'sports',
  'play', 'playing', 'party', 'partying', 'parties', 'picnic', 'gathering', 'wedding', 'outing', 'event',
  'outdoor', 'outdoors', 'outside', 'indoor', 'indoors', 'inside', 'home', 'house', 'school', 'office', 'college',
  'park', 'playground', 'rooftop', 'terrace', 'garden', 'window', 'windows', 'mask', 'purifier',
  'english', 'hindi', 'hinglish', 'language', 'voice', 'text',
  'hour', 'hours', 'hr', 'hrs', 'minute', 'minutes', 'time', 'slot', 'best', 'clean', 'cleanest', 'good', 'bad',
  'safe', 'unsafe', 'healthy', 'unhealthy', 'here', 'there', 'anywhere', 'somewhere', 'area', 'city', 'place',
  'location', 'me', 'you', 'us', 'it', 'them', 'what', 'whats', "what's", 'which', 'when', 'where', 'how', 'why',
  'please', 'right', 'tell', 'show', 'check', 'find', 'give', 'get', 'about', 'can', 'i', 'we', 'should', 'would',
  'could', 'is', 'are', 'will', 'was', 'do', 'does', 'hi', 'hello', 'hey', 'like', 'level', 'levels', 'send',
  'in', 'of', 'on', 'at', 'for', 'by', 'near', 'around', 'during', 'before', 'after', 'into', 'so', 'very', 'more', 'less',
  'vs', 'versus', 'than', 'and', 'or', 'from', 'to', 'with', 'between',
  'अभी', 'आज', 'कल', 'सुबह', 'दोपहर', 'शाम', 'रात', 'बाहर', 'घर', 'अंदर', 'हवा', 'प्रदूषण', 'मौसम', 'तापमान',
  'बारिश', 'सर्दियों', 'सर्दी', 'गर्मी', 'बच्चों', 'बच्चे', 'बुजुर्गों', 'बुजुर्ग', 'परिवार', 'लोगों', 'पार्टी',
  'टहलने', 'सैर', 'खेलने', 'स्कूल', 'पार्क', 'छत', 'सड़क', 'हिंदी', 'अंग्रेजी', 'यहाँ', 'वहाँ', 'पूर्वानुमान',
]);

function toTitleCaseCity(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function normalizeLocationToken(raw: string): string {
  return raw
    .trim()
    .replace(/^[\s"'`.,?!।-]+|[\s"'`.,?!।-]+$/g, '')
    .replace(/^(?:the|city of|town of)\s+/i, '')
    .replace(
      /\s+(?:today|tonight|tomorrow|right now|now|please|forecast|weather|aqi|air quality|air|pollution|temperature|mein|me|ka|ki|ke)$/i,
      ''
    )
    .trim();
}

function isValidCandidate(candidate: string): boolean {
  if (!candidate || candidate.length < 2 || candidate.length > 42) return false;
  if (/^\d+$/.test(candidate)) return false;

  const lower = candidate.toLowerCase();
  if (STOPWORDS.has(lower) || STOPWORDS.has(candidate)) return false;

  const tokens = lower.split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 3) return false;
  if (tokens.every((t) => STOPWORDS.has(t))) return false;
  const allowFirst = new Set(['new', 'los', 'san', 'las', 'fort', 'port', 'saint', 'st', 'mount', 'navi', 'greater']);
  if (tokens.length > 1 && STOPWORDS.has(tokens[0]) && !allowFirst.has(tokens[0])) return false;
  if (tokens.length > 1 && STOPWORDS.has(tokens[tokens.length - 1])) return false;

  return true;
}

function collectCandidatesFromText(question: string): string[] {
  const candidates: string[] = [];

  // 1. Direct Hindi Devanagari city matches
  for (const [hiName, enName] of Object.entries(HINDI_CITY_MAP)) {
    if (question.includes(hiName)) {
      candidates.push(enName);
    }
  }

  // 2. General Devanagari / Hinglish postpositions: "<City> में / का / की / के"
  const hiPostRegex = /([^\s,?!.।]{2,24}(?:\s+[^\s,?!.।]{2,20})?)\s+(?:में|मे|का|की|के|पर)(?=\s|$|[?!.।,])/g;
  for (const match of question.matchAll(hiPostRegex)) {
    const cleaned = normalizeLocationToken(match[1] || '');
    if (cleaned && HINDI_CITY_MAP[cleaned]) {
      candidates.push(HINDI_CITY_MAP[cleaned]);
    } else if (isValidCandidate(cleaned)) {
      candidates.push(toTitleCaseCity(cleaned));
    }
  }

  // 3. Roman Hinglish postpositions: "Delhi mein hawa", "mirzapur ka aqi"
  const hinglishRegex =
    /\b([A-Za-z][A-Za-z\s.'-]{1,28}?)\s+(?:mein|me|ka|ki|ke)\s+(?:hawa|aqi|pm2\.?5|weather|mausam|forecast|barish|pradushan|pradooshan|kaisi|kaisa|kitna|kitni|haal)\b/gi;
  for (const match of question.matchAll(hinglishRegex)) {
    const cleaned = normalizeLocationToken(match[1] || '');
    if (isValidCandidate(cleaned)) candidates.push(toTitleCaseCity(cleaned));
  }

  // 4. English preposition patterns: "forecast of mirzapur", "AQI in Mumbai", "weather for Tokyo"
  const enPrepRegex =
    /\b(?:of|in|at|for|near|around|about|visiting|visit)\s+([A-Za-z][A-Za-z\s.'-]{1,34}?)(?=\s+(?:today|tonight|tomorrow|right now|now|for|with|and|or|during|before|after|vs|versus|is|are|was|will|can|look|looks|please)\b|[?!.,]|$)/gi;
  for (const match of question.matchAll(enPrepRegex)) {
    const cleaned = normalizeLocationToken(match[1] || '');
    if (isValidCandidate(cleaned)) candidates.push(toTitleCaseCity(cleaned));
  }

  // 5. Prefix city before metric: "mirzapur forecast", "what is mirzapur aqi", "New York weather"
  const prefixRegex =
    /\b([A-Za-z][A-Za-z.'-]{1,20}(?:\s+[A-Za-z.'-]{1,18})?)\s+(?:forecast|weather|aqi|air quality|air|pollution|pm2\.?5|temperature)\b/gi;
  for (const match of question.matchAll(prefixRegex)) {
    const cleaned = normalizeLocationToken(match[1] || '');
    if (isValidCandidate(cleaned)) candidates.push(toTitleCaseCity(cleaned));
  }

  // 6. Capitalized standalone place fallback (e.g., "How is Tokyo?" or "Mirzapur")
  const capQuestion = question.replace(/^(?:What|When|Where|Which|How|Why|Is|Are|Can|Could|Should|Will|Would|Tell|Check|Show|Find|Hi|Hello|Hey)\b\s*/i, '');
  const singleOrDoubleCap = capQuestion.match(/\b([A-Z][a-z]{2,18}(?:\s+[A-Z][a-z]{2,18})?)\b/g);
  if (singleOrDoubleCap) {
    for (const token of singleOrDoubleCap) {
      const cleaned = normalizeLocationToken(token);
      if (isValidCandidate(cleaned)) candidates.push(toTitleCaseCity(cleaned));
    }
  }

  // 7. Lowercase fallback after removing all stopwords (e.g. "mirzapur" or "tell me pragadva")
  if (candidates.length === 0) {
    const residualWords = question
      .replace(/[?!.,।]/g, ' ')
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => /^[A-Za-z][A-Za-z'-]{1,24}$/.test(w) && !STOPWORDS.has(w.toLowerCase()));
    if (residualWords.length >= 1 && residualWords.length <= 2) {
      const joined = normalizeLocationToken(residualWords.join(' '));
      if (isValidCandidate(joined)) {
        candidates.push(toTitleCaseCity(joined));
      }
    }
  }

  // Deduplicate preserving priority order in Title Case
  const seen = new Set<string>();
  return candidates.filter((c) => {
    const k = c.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function extractMentionedLocation(
  question: string,
  history?: Array<{ role: 'user' | 'assistant'; text: string }>,
  currentLocationName?: string
): string | null {
  const candidates = collectCandidatesFromText(question);
  const currentLower = (currentLocationName || '').trim().toLowerCase();

  // Prefer any candidate that differs from the currently active location
  const switched = candidates.find((c) => {
    const cl = c.toLowerCase();
    return cl !== currentLower && !currentLower.includes(cl);
  });
  if (switched) return switched;
  if (candidates.length > 0) return candidates[0];

  // Follow-up context support ("What about kids playing there?", "वहाँ कल कैसा रहेगा?")
  if (history && history.length > 0 && /\b(there|that place|that city|same city)\b|वहाँ|वहा/i.test(question)) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i]?.role === 'user') {
        const prev = collectCandidatesFromText(history[i].text);
        if (prev.length > 0) return prev[0];
      }
    }
  }

  return null;
}
