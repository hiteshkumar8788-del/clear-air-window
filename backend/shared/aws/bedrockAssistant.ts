import { ConverseCommand, type Message } from '@aws-sdk/client-bedrock-runtime';
import type { StatisticalTrendInsight } from '../engine/trendAnalysis.js';
import type {
  AirQualityBundle,
  AssistantResponse,
  HourlyForecastPoint,
  LocationPoint,
  RecommendationResult,
  TwoPinComparisonSnapshot,
} from '../types/domain.js';
import { getBedrockClient } from '../utils/awsClients.js';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export type AssistantLanguage = 'auto' | 'en' | 'hi';

export interface AssistantContext {
  question: string;
  locationName: string;
  bundle: AirQualityBundle;
  recommendations: RecommendationResult;
  trendInsight: StatisticalTrendInsight;
  history?: ChatTurn[];
  language?: AssistantLanguage;
  userName?: string;
  resolvedLocation?: LocationPoint;
  comparisonContext?: TwoPinComparisonSnapshot;
}

interface PeriodSummary {
  morningPm25: number | null;
  afternoonPm25: number | null;
  eveningPm25: number | null;
  nightPm25: number | null;
  minTemp: number | null;
  maxTemp: number | null;
  maxRain: number | null;
}

const DISCLAIMER_EN =
  'Based on live Open-Meteo model forecasts — a helpful guide, not medical advice.';
const DISCLAIMER_HI =
  'यह लाइव Open-Meteo मॉडल पूर्वानुमान पर आधारित जानकारी है, चिकित्सीय सलाह नहीं है।';

const HINGLISH_HINT_RE =
  /\b(kya|kab|kaise|kyun|kyu|aaj|kal|bahar|hawa|pradushan|pradooshan|saaf|samay|kaun|kitna|kitni|batao|bataiye|kahan|jaana|jana|chalna|daudna|ghumne|pehen|pehan|mausam|accha|achha|kharab|behtar|shukriya|dhanyawad|namaste|hindi|sair|theek|thik|bachche|bache|bujurg|buzurg|barish|thand|shaam|subah|raat|khidki|ghar|khelna|kaisa|kaisi|chahiye|sakte|sakta|sakti)\b/i;

export function detectResponseLanguage(
  question: string,
  preferred: AssistantLanguage = 'auto'
): 'en' | 'hi' {
  if (preferred === 'hi') return 'hi';
  if (preferred === 'en') return 'en';
  if (/[\u0900-\u097F]/.test(question)) return 'hi';
  if (HINGLISH_HINT_RE.test(question)) return 'hi';
  return 'en';
}

function formatClock12(isoLocal: string | null | undefined): string {
  if (!isoLocal) return 'N/A';
  const timePart = isoLocal.split('T')[1] || '00:00';
  const [hRaw, mRaw = '00'] = timePart.split(':');
  const h = Number(hRaw);
  if (!Number.isFinite(h)) return isoLocal;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mRaw} ${suffix}`;
}

function avgFinite(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((s, n) => s + n, 0) / valid.length) * 10) / 10;
}

function summarizePeriods(hourly: HourlyForecastPoint[]): PeriodSummary {
  const upcoming = hourly.slice(0, 24);
  const byBucket = {
    morning: [] as number[],
    afternoon: [] as number[],
    evening: [] as number[],
    night: [] as number[],
  };
  const temps: number[] = [];
  const rains: number[] = [];

  for (const pt of upcoming) {
    const hour = Number((pt.time.split('T')[1] || '00').split(':')[0]);
    if (typeof pt.pm2_5 === 'number' && Number.isFinite(pt.pm2_5)) {
      if (hour >= 6 && hour < 12) byBucket.morning.push(pt.pm2_5);
      else if (hour >= 12 && hour < 17) byBucket.afternoon.push(pt.pm2_5);
      else if (hour >= 17 && hour < 22) byBucket.evening.push(pt.pm2_5);
      else byBucket.night.push(pt.pm2_5);
    }
    if (typeof pt.temperature_2m === 'number' && Number.isFinite(pt.temperature_2m)) {
      temps.push(pt.temperature_2m);
    }
    if (typeof pt.precipitation === 'number' && Number.isFinite(pt.precipitation)) {
      rains.push(pt.precipitation);
    }
  }

  return {
    morningPm25: avgFinite(byBucket.morning),
    afternoonPm25: avgFinite(byBucket.afternoon),
    eveningPm25: avgFinite(byBucket.evening),
    nightPm25: avgFinite(byBucket.night),
    minTemp: temps.length ? Math.round(Math.min(...temps) * 10) / 10 : null,
    maxTemp: temps.length ? Math.round(Math.max(...temps) * 10) / 10 : null,
    maxRain: rains.length ? Math.round(Math.max(...rains) * 10) / 10 : null,
  };
}

function translateCategoryHindi(label: string): string {
  switch (label) {
    case 'Good':
      return 'अच्छी (Good)';
    case 'Moderate':
      return 'मध्यम (Moderate)';
    case 'Unhealthy for Sensitive Groups':
      return 'संवेदनशील लोगों के लिए अस्वास्थ्यकर';
    case 'Unhealthy':
      return 'अस्वास्थ्यकर (Unhealthy)';
    case 'Very Unhealthy':
      return 'बहुत अस्वास्थ्यकर';
    case 'Hazardous':
      return 'खतरनाक (Hazardous)';
    default:
      return 'उपलब्ध नहीं';
  }
}

const COMPARISON_QUESTION_RE =
  /(?:\bcompare\b|\bcomparison\b|\bbetween\b|\bvs\.?\b|\bversus\b|\blocation\s*[ab]\b|\bpin\s*[ab]\b|\btwo\s*locations?\b|\bboth\s*(?:locations?|places|pins)\b|\bwhich\s*(?:is|has|place|location|spot|ground)\b|तुलना|दोनों|में\s*से\s*(?:कहाँ|कौन)|लोकेशन\s*[ab])/i;

function fmtDistWords(km: number, hi: boolean): string {
  if (!Number.isFinite(km)) return hi ? 'पास कोई सेंसर नहीं' : 'no nearby sensor';
  if (km < 1) {
    const m = Math.max(50, Math.round(km * 1000));
    return hi ? `${m} मीटर दूर` : `${m} m away`;
  }
  return hi ? `${km.toFixed(1)} किमी दूर` : `${km.toFixed(1)} km away`;
}

function answerComparisonHindi(c: TwoPinComparisonSnapshot, userName?: string): string {
  const greet = userName ? `${userName} जी` : 'दोस्त';
  const win = c.winnerId === 'pin-b' ? c.pinB : c.pinA;
  const lose = c.winnerId === 'pin-b' ? c.pinA : c.pinB;
  const winScore = c.timeMode === 'slot' && win.projectedAvgAqi !== undefined ? win.projectedAvgAqi : win.estimatedAqi;
  const loseScore = c.timeMode === 'slot' && lose.projectedAvgAqi !== undefined ? lose.projectedAvgAqi : lose.estimatedAqi;
  const winDist = fmtDistWords(win.nearestDistanceKm, true);
  const loseRange = lose.tier === 'UNVERIFIED' ? `${lose.rangeLow}–${lose.rangeHigh} AQI (अनिश्चित सीमा)` : `लगभग ${loseScore} AQI`;

  if (!Number.isFinite(winScore)) {
    return `नमस्ते ${greet} 🌸, अभी इन दोनों जगहों के पास सक्रिय वायु गुणवत्ता सेंसर उपलब्ध नहीं हैं। कृपया Explore Map में शहर के पास दो पिन चुनें 📍।`;
  }

  return `${greet} 🌸, ${c.windowLabel} के लिए ${win.name} अधिक साफ और भरोसेमंद है ✨🌿! यहाँ अनुमानित स्तर ~${winScore} AQI (सेंसर ${winDist}, ${win.confidencePct}% भरोसा) है, जबकि ${lose.name} में ${loseRange} (${lose.confidencePct}% भरोसा) दिख रहा है 📍।`;
}

function answerComparisonEnglish(c: TwoPinComparisonSnapshot, userName?: string): string {
  const greet = userName ? `Hi ${userName}` : 'Hey there';
  const win = c.winnerId === 'pin-b' ? c.pinB : c.pinA;
  const lose = c.winnerId === 'pin-b' ? c.pinA : c.pinB;
  const winScore = c.timeMode === 'slot' && win.projectedAvgAqi !== undefined ? win.projectedAvgAqi : win.estimatedAqi;
  const loseScore = c.timeMode === 'slot' && lose.projectedAvgAqi !== undefined ? lose.projectedAvgAqi : lose.estimatedAqi;
  const winDist = fmtDistWords(win.nearestDistanceKm, false);
  const loseText =
    lose.tier === 'UNVERIFIED'
      ? `a wider uncertain range of ${lose.rangeLow}–${lose.rangeHigh} AQI (${lose.confidencePct}% reliable)`
      : `~${loseScore} AQI (${lose.confidencePct}% reliable)`;

  if (!Number.isFinite(winScore)) {
    return `${greet} 🌸, I couldn't find active air sensors within 15 km of those two spots right now. Try choosing two locations closer to city stations 📍!`;
  }

  const histTip =
    c.timeMode === 'slot' && typeof win.historicalAvgAqi === 'number'
      ? ` Yesterday during this same window, ${win.name} averaged ~${win.historicalAvgAqi} AQI 📊.`
      : '';

  return `${greet}! 🌸 For ${c.windowLabel}, ${win.name} is cleaner and more reliable ✨🌿 — expected around ~${winScore} AQI with a nearby sensor (${winDist}, ${win.confidencePct}% confidence), compared to ${lose.name} at ${loseText} 📍.${histTip}`;
}

function buildGroundedFacts(ctx: AssistantContext, lang: 'en' | 'hi', periods: PeriodSummary): string[] {
  const { bundle, recommendations, locationName, comparisonContext } = ctx;
  const facts: string[] = [];
  if (comparisonContext && COMPARISON_QUESTION_RE.test(ctx.question)) {
    facts.push(comparisonContext.verdictHeadline);
    return facts;
  }
  const top = recommendations.recommendations[0];

  if (lang === 'hi') {
    if (bundle.current.pm2_5 !== null) {
      facts.push(
        `${locationName}: अभी PM2.5 ${bundle.current.pm2_5.toFixed(1)} µg/m³ और US AQI ${bundle.current.us_aqi ?? 'उपलब्ध नहीं'} (${translateCategoryHindi(bundle.current.us_aqi_category.label)}) है।`
      );
    }
    if (bundle.weather.temperature_2m !== null || bundle.weather.wind_speed_10m !== null) {
      facts.push(
        `मौसम: तापमान ${bundle.weather.temperature_2m?.toFixed(1) ?? 'N/A'}°C, हवा की गति ${bundle.weather.wind_speed_10m?.toFixed(1) ?? 'N/A'} km/h, नमी ${bundle.weather.relative_humidity_2m ?? 'N/A'}%।`
      );
    }
    if (top) {
      facts.push(
        `सबसे साफ ${recommendations.duration_hours} घंटे का समय: ${formatClock12(top.start)} से ${formatClock12(top.end)} (औसत PM2.5 ${top.average_pm25.toFixed(1)} µg/m³)।`
      );
    }
    return facts;
  }

  if (bundle.current.pm2_5 !== null) {
    facts.push(
      `${locationName}: PM2.5 is ${bundle.current.pm2_5.toFixed(1)} µg/m³, US AQI is ${bundle.current.us_aqi ?? 'N/A'} (${bundle.current.us_aqi_category.label}).`
    );
  }
  if (bundle.weather.wind_speed_10m !== null) {
    facts.push(
      `Weather: ${bundle.weather.temperature_2m?.toFixed(1) ?? 'N/A'}°C, wind ${bundle.weather.wind_speed_10m.toFixed(1)} km/h, humidity ${bundle.weather.relative_humidity_2m ?? 'N/A'}%.`
    );
  }
  if (top) {
    facts.push(
      `Cleanest ${recommendations.duration_hours}h window: ${formatClock12(top.start)} to ${formatClock12(top.end)} (avg PM2.5 ${top.average_pm25.toFixed(1)} µg/m³).`
    );
  }
  if (periods.morningPm25 !== null || periods.eveningPm25 !== null) {
    facts.push(
      `Day periods PM2.5 avg — Morning: ${periods.morningPm25 ?? 'N/A'}, Afternoon: ${periods.afternoonPm25 ?? 'N/A'}, Evening: ${periods.eveningPm25 ?? 'N/A'} µg/m³.`
    );
  }
  return facts;
}

function answerHindiGrounded(ctx: AssistantContext, periods: PeriodSummary): string {
  if (ctx.comparisonContext && COMPARISON_QUESTION_RE.test(ctx.question)) {
    return answerComparisonHindi(ctx.comparisonContext, ctx.userName);
  }
  const q = ctx.question.toLowerCase().trim();
  const { bundle, recommendations, trendInsight, locationName, userName } = ctx;
  const top = recommendations.recommendations[0];
  const alt = recommendations.recommendations[1];
  const pm25 = bundle.current.pm2_5;
  const aqi = bundle.current.us_aqi;
  const catHi = translateCategoryHindi(bundle.current.us_aqi_category.label);
  const temp = bundle.weather.temperature_2m;
  const wind = bundle.weather.wind_speed_10m;
  const rain = periods.maxRain;
  const greetName = userName ? `${userName} जी` : 'दोस्त';

  const isElevated = aqi !== null && aqi > 100;
  const isHigh = aqi !== null && aqi > 150;
  const bestTimePhrase = top
    ? `${formatClock12(top.start)} से ${formatClock12(top.end)} (औसत PM2.5 ${top.average_pm25.toFixed(1)} µg/m³)`
    : 'अगले साफ समय';

  if (/^(नमस्ते|हेलो|हाय|namaste|hi|hello|hey|help|मदद)\b/i.test(q)) {
    return `नमस्ते ${greetName}! 🌸 मैं ${locationName} के मौसम और हवा के बारे में आपकी मदद करने के लिए यहाँ हूँ। 🌤️ अभी यहाँ US AQI ${aqi !== null ? Math.round(aqi) : 'उपलब्ध नहीं'} (${catHi}) और तापमान ${temp !== null ? `${temp.toFixed(1)}°C` : 'उपलब्ध नहीं'} है। आप बच्चों के खेलने 🧸, बुजुर्गों की सैर 👵🏽, पार्टी 🎉 या मौसम के बारे में आराम से पूछ सकते हैं!`;
  }

  if (/बच्च|बेटा|बेटी|खेल|पार्क|स्कूल|शिशु|bachch|bache|child|kid|play|park|school/.test(q)) {
    const tempTip =
      temp !== null && temp < 15
        ? ` मौसम थोड़ा ठंडा (${temp.toFixed(1)}°C) भी है, तो प्यारे बच्चों को गर्म स्वेटर जरूर पहनाएं 🧣।`
        : '';
    if (isHigh) {
      return `अरे ${greetName}, अभी ${locationName} में हवा थोड़ी भारी है — US AQI ${Math.round(aqi!)} (${catHi}) और PM2.5 ${pm25?.toFixed(1) ?? 'N/A'} µg/m³ है 🌫️। अभी बच्चों के लिए घर के अंदर मजेदार खेल खेलना ज्यादा सुरक्षित रहेगा 🧸✨।${top ? ` अगर थोड़ा बाहर ले जाना हो तो ${bestTimePhrase} के बीच हवा तुलनात्मक रूप से साफ रहेगी 🌿।` : ''}${tempTip}`;
    }
    if (isElevated) {
      return `${locationName} में अभी US AQI ${Math.round(aqi!)} (${catHi}) है 🌤️। बच्चे थोड़ी देर के लिए बाहर खेल सकते हैं, बस बहुत ज्यादा भाग-दौड़ कम रखें 💛।${top ? ` खेलने के लिए सबसे प्यारा समय ${bestTimePhrase} रहेगा ✨।` : ''}${tempTip}`;
    }
    return `जी हाँ! 🌿 ${locationName} में अभी हवा ${catHi} (US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'}) है, तो बच्चे खुशी-खुशी बाहर पार्क में खेल सकते हैं 🎈☀️।${top ? ` सबसे साफ समय ${bestTimePhrase} रहेगा 🌸।` : ''}${tempTip}`;
  }

  if (/बुजुर्ग|दादा|दादी|नाना|नानी|वरिष्ठ|माता|पिता|bujurg|buzurg|elder|senior|grandparent/.test(q)) {
    const morningVsAfternoon =
      periods.morningPm25 !== null && periods.afternoonPm25 !== null && periods.afternoonPm25 + 5 < periods.morningPm25
        ? ` सर्दियों में सुबह की अपेक्षा दोपहर में (${periods.afternoonPm25} µg/m³) हवा ज्यादा सुकून भरी रहती है ☀️।`
        : '';
    if (isHigh) {
      return `नमस्ते ${greetName} 💙, अभी ${locationName} में US AQI ${Math.round(aqi!)} (${catHi}) है, इसलिए आज बुजुर्गों के लिए बाहर टहलना थोड़ा थकाने वाला हो सकता है 😷। घर के अंदर हल्की चहलकदमी करना ज्यादा आरामदायक रहेगा 🏡।${top ? ` यदि बाहर जाना जरूरी हो तो ${bestTimePhrase} के बीच धीमी सैर बेहतर रहेगी 🌿।` : ''}${morningVsAfternoon}`;
    }
    return `${locationName} में अभी US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'} (${catHi}) और तापमान ${temp !== null ? `${temp.toFixed(1)}°C` : 'N/A'} है 🌸। बुजुर्ग आराम से हल्की सैर के लिए ${top ? `${bestTimePhrase} का समय चुन सकते हैं 🚶🏽‍♂️🌿` : 'बाहर जा सकते हैं'}।${morningVsAfternoon}`;
  }

  if (/पार्टी|पिकनिक|समारोह|दावत|छत|बगीच|क्रिसमस|शादी|party|picnic|terrace|rooftop|christmas|event|celebrat/.test(q)) {
    const eveningPm = periods.eveningPm25 ?? pm25;
    const rainNote =
      rain !== null && rain > 0.2
        ? ` हल्की बारिश (${rain.toFixed(1)} mm/h) के भी आसार हैं, तो ढकी जगह बढ़िया रहेगी ☔।`
        : ' बारिश की चिंता नहीं है ✨।';
    const tempNote =
      temp !== null
        ? temp < 16
          ? ` तापमान ${temp.toFixed(1)}°C के आसपास ठंडा रहेगा, तो प्यारी सी शॉल या जैकेट रख लें 🧣।`
          : ` तापमान ${temp.toFixed(1)}°C काफी सुहावना रहेगा 🌸।`
        : '';
    if ((eveningPm !== null && eveningPm > 75) || isHigh) {
      return `जश्न के लिए विचार बढ़िया है 🎉, लेकिन ${locationName} में शाम का अनुमानित PM2.5 ${eveningPm?.toFixed(1) ?? 'N/A'} µg/m³ और US AQI ${aqi ?? 'N/A'} (${catHi}) है 🌫️। छत की बजाय इंडोर या कवर्ड जगह में पार्टी रखना सबके लिए ज्यादा मजेदार और आरामदायक रहेगा 🎶💛।${rainNote}${tempNote}`;
    }
    return `वाह, पार्टी के लिए मौसम बहुत प्यारा है! 🎉✨ ${locationName} में शाम का अनुमानित PM2.5 ${eveningPm?.toFixed(1) ?? 'N/A'} µg/m³ (${catHi}) है।${rainNote}${tempNote}`;
  }

  if (/बारिश|ठंड|गर्मी|जैकेट|स्वेटर|छाता|मौसम|तापमान|नमी|barish|thand|mausam|weather|rain|cold|hot|jacket|umbrella|temp/.test(q)) {
    const rainInfo =
      rain !== null && rain > 0.2
        ? `अगले 24 घंटों में ${rain.toFixed(1)} mm/h तक बारिश हो सकती है, तो प्यारा सा छाता साथ रखें ☔।`
        : 'अगले 24 घंटों में बारिश के आसार नहीं हैं ☀️।';
    const tempRange =
      periods.minTemp !== null && periods.maxTemp !== null
        ? ` आज तापमान ${periods.minTemp}°C से ${periods.maxTemp}°C के बीच रहने की उम्मीद है।`
        : '';
    const clothes =
      temp !== null && temp <= 17
        ? ' बाहर थोड़ी ठंडक है, हल्की जैकेट या स्वेटर जरूर पहनें 🧣।'
        : '';
    return `${locationName} में अभी तापमान ${temp !== null ? `${temp.toFixed(1)}°C` : 'N/A'} 🌡️, नमी ${bundle.weather.relative_humidity_2m ?? 'N/A'}% और हवा ${wind !== null ? `${wind.toFixed(1)} km/h` : 'N/A'} है।${tempRange} ${rainInfo}${clothes}`;
  }

  if (/सुबह|शाम|दोपहर|रात|subah|shaam|raat|morning|evening|afternoon|tonight/.test(q)) {
    return `${locationName} में दिन भर का अनुमानित PM2.5 स्तर 🌸: सुबह ${periods.morningPm25 ?? 'N/A'} µg/m³ 🌅, दोपहर ${periods.afternoonPm25 ?? 'N/A'} µg/m³ ☀️, और शाम ${periods.eveningPm25 ?? 'N/A'} µg/m³ 🌆 है।${top ? ` सबसे साफ समय ${bestTimePhrase} रहेगा ✨।` : ''}`;
  }

  if (/खिड़की|घर|प्यूरीफायर|मास्क|khidki|ghar|window|purifier|mask/.test(q)) {
    const maskTip = isElevated
      ? 'बाहर जाते समय आरामदायक N95 मास्क पहनना बहुत अच्छा रहेगा 😷💙।'
      : 'सामान्य समय में मास्क की ज्यादा जरूरत नहीं है, बस धूल वाली जगह पर ध्यान रखें 🌸।';
    return `${locationName} में अभी US AQI ${aqi ?? 'N/A'} (${catHi}) है। जब बाहर प्रदूषण ज्यादा हो (${formatClock12(trendInsight.peak_hour)} के आसपास), तब खिड़कियाँ बंद रखें और ${top ? `${bestTimePhrase} के साफ समय में` : 'हवा साफ होने पर'} ताजी हवा के लिए खोलें 🪟🌿। ${maskTip}`;
  }

  if (/pm2\.?5|pm10|aqi|क्या है|मतलब|kya hai|matlab/.test(q)) {
    return `बहुत अच्छा सवाल है! 🌸 PM2.5 हवा में मौजूद बहुत छोटे कण होते हैं, और US AQI 0 से 500 का एक आसान स्कोर है जो हवा की स्थिति बताता है ✨। अभी ${locationName} में PM2.5 ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'N/A'} और US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'} (${catHi}) है 🌤️।`;
  }

  if (/कब|समय|बाहर|टहल|सैर|दौड़|व्यायाम|साइकिल|साफ|ऑफिस|कॉलेज|kab|samay|bahar|saaf|sair|daud|walk|run|best|when|window|clean|jog|cycl/.test(q)) {
    if (!top) {
      return `अभी ${locationName} में PM2.5 ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'N/A'} है, और अभी पूरे ${recommendations.duration_hours} घंटे के स्लॉट उपलब्ध नहीं हैं 🌸।`;
    }
    const compare =
      top.percent_better_than_avg > 0 && recommendations.baseline_24h_avg_pm25
        ? `, जो दिन के औसत (${recommendations.baseline_24h_avg_pm25} µg/m³) से करीब ${top.percent_better_than_avg}% बेहतर है`
        : '';
    const altNote = alt
      ? ` इसके अलावा ${formatClock12(alt.start)} से ${formatClock12(alt.end)} का समय (${alt.average_pm25.toFixed(1)} µg/m³) भी काफी अच्छा है 🌿।`
      : '';
    return `${locationName} में ${recommendations.duration_hours} घंटे बाहर जाने के लिए सबसे प्यारा और साफ समय ${bestTimePhrase} है ✨${compare}।${altNote}`;
  }

  if (/क्यों|ज्यादा|खराब|बढ़|पूर्वानुमान|आगे|कल|kyun|kyu|zyada|kharab|trend|forecast|why|high/.test(q)) {
    const windNote =
      wind !== null && wind < 8
        ? `हवा हल्की (${wind.toFixed(1)} km/h) है 🍃।`
        : wind !== null
          ? `हवा की गति ${wind.toFixed(1)} km/h है 💨।`
          : '';
    return `${greetName}, ${locationName} में अभी US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'} (${catHi}), PM2.5 ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'N/A'} और तापमान ${temp !== null ? `${temp.toFixed(1)}°C` : 'N/A'} है 🌤️। ${windNote}${top ? ` सबसे साफ ${recommendations.duration_hours} घंटे का समय ${bestTimePhrase} रहेगा ✨,` : ''} और सबसे कम प्रदूषण ${formatClock12(trendInsight.lowest_hour)} (${trendInsight.lowest_pm25 ?? 'N/A'} µg/m³) के आसपास रहने का अनुमान है 🌿।`;
  }

  return `नमस्ते ${greetName}! 🌸 ${locationName} में अभी हवा ${catHi} है (US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'}, PM2.5 ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'N/A'}) और तापमान ${temp !== null ? `${temp.toFixed(1)}°C` : 'N/A'} है।${top ? ` बाहर जाने के लिए सबसे साफ ${recommendations.duration_hours} घंटे का समय ${bestTimePhrase} रहेगा ✨🌿।` : ''}`;
}

function answerEnglishGrounded(ctx: AssistantContext, periods: PeriodSummary): string {
  if (ctx.comparisonContext && COMPARISON_QUESTION_RE.test(ctx.question)) {
    return answerComparisonEnglish(ctx.comparisonContext, ctx.userName);
  }
  const q = ctx.question.toLowerCase().trim();
  const { bundle, recommendations, trendInsight, locationName, userName } = ctx;
  const top = recommendations.recommendations[0];
  const alt = recommendations.recommendations[1];
  const pm25 = bundle.current.pm2_5;
  const aqi = bundle.current.us_aqi;
  const category = bundle.current.us_aqi_category.label;
  const temp = bundle.weather.temperature_2m;
  const wind = bundle.weather.wind_speed_10m;
  const rain = periods.maxRain;
  const greet = userName ? `Hi ${userName}` : 'Hey there';

  const isElevated = aqi !== null && aqi > 100;
  const isHigh = aqi !== null && aqi > 150;
  const bestSlot = top
    ? `${formatClock12(top.start)} to ${formatClock12(top.end)} (avg PM2.5 ${top.average_pm25.toFixed(1)} µg/m³)`
    : 'the cleanest upcoming slot';

  if (/^(hi|hello|hey|good morning|good evening|help)\b/.test(q)) {
    return `${greet}! 🌸 I'm here to gently help you plan your day in ${locationName}. Right now the air is ${category} (US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'}) and it's ${temp !== null ? `${temp.toFixed(1)}°C` : 'mild'} outside 🌤️. Feel free to ask about kids playing 🧸, elderly walks 👵🏽, parties 🎉, or today's weather!`;
  }

  if (/\b(kid|kids|child|children|son|daughter|baby|toddler|play|playground|park|school)\b/.test(q)) {
    const tempTip =
      temp !== null && temp < 15
        ? ` Also, it's a bit chilly (${temp.toFixed(1)}°C), so a cozy sweater will keep them comfy 🧣.`
        : '';
    if (isHigh) {
      return `${greet} 💙, right now ${locationName}'s air is ${category} (US AQI ${Math.round(aqi!)}, PM2.5 ${pm25?.toFixed(1) ?? 'N/A'} µg/m³) 🌫️. Cozy indoor games are much kinder on little lungs right now 🧸✨.${top ? ` If you want a short outdoor break, ${bestSlot} looks like the cleanest window today 🌿.` : ''}${tempTip}`;
    }
    if (isElevated) {
      return `${greet} 🌸, in ${locationName}, US AQI is currently ${Math.round(aqi!)} (${category}) 🌤️. Kids can enjoy brief outdoor play, though taking it easy or waiting for ${bestSlot} is even gentler 🌿.${tempTip}`;
    }
    return `Good news${userName ? `, ${userName}` : ''}! 🌿 Air quality in ${locationName} is ${category} (US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'}), so kids can happily play outside today 🎈☀️.${top ? ` The freshest ${recommendations.duration_hours}-hour stretch is ${bestSlot} ✨.` : ''}${tempTip}`;
  }

  if (/\b(elder|elders|elderly|senior|seniors|grandparent|grandparents|grandma|grandpa|old|aged|parents)\b/.test(q)) {
    const morningNote =
      periods.morningPm25 !== null && periods.afternoonPm25 !== null && periods.afternoonPm25 + 5 < periods.morningPm25
        ? ` A gentle tip: afternoon air (${periods.afternoonPm25} µg/m³) is fresher than early morning (${periods.morningPm25} µg/m³) today ☀️.`
        : '';
    if (isHigh) {
      return `${greet} 💙, air quality in ${locationName} is ${category} (US AQI ${Math.round(aqi!)}) right now, so it's kinder on elders to rest indoors or stretch at home today 🏡😷.${top ? ` If heading out briefly, a slow stroll around ${bestSlot} is the softest option 🌿.` : ''}${morningNote}`;
    }
    return `For elderly family members in ${locationName}, the air is ${category} (US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'}) at ${temp !== null ? `${temp.toFixed(1)}°C` : 'a mild temperature'} 🌸.${top ? ` The cleanest, calmest window for a gentle walk is ${bestSlot} 🚶🏽‍♂️🌿.` : ''}${morningNote}`;
  }

  if (/\b(party|partying|parties|picnic|rooftop|terrace|garden|wedding|gathering|bbq|christmas|celebrat|event|hangout)\b/.test(q)) {
    const eveningPm = periods.eveningPm25 ?? pm25;
    const rainNote =
      rain !== null && rain > 0.2
        ? ` Light rain (up to ${rain.toFixed(1)} mm/h) is possible, so a covered spot is safest ☔.`
        : ' No rain is expected ✨.';
    const tempNote =
      temp !== null
        ? temp < 16
          ? ` It will feel crisp around ${temp.toFixed(1)}°C, so cozy jackets or heaters will keep everyone happy 🧣.`
          : ` Temperature around ${temp.toFixed(1)}°C should feel lovely 🌸.`
        : '';
    if ((eveningPm !== null && eveningPm > 75) || isHigh) {
      return `Sounds like a fun plan! 🎉 Just a gentle heads-up: evening PM2.5 in ${locationName} is around ${eveningPm?.toFixed(1) ?? 'N/A'} µg/m³ (US AQI ${aqi ?? 'N/A'}, ${category}) 🌫️. Hosting indoors or in a cozy covered space will keep everyone much more comfortable — or aim for ${bestSlot} 🌿.${rainNote}${tempNote}`;
    }
    return `Yay, it looks lovely for a party in ${locationName}! 🎉✨ Evening PM2.5 is around ${eveningPm?.toFixed(1) ?? 'N/A'} µg/m³ (${category}).${rainNote}${tempNote}`;
  }

  if (/\b(weather|rain|umbrella|cold|chilly|warm|hot|jacket|sweater|coat|humidity|fog|temperature)\b/.test(q)) {
    const rainText =
      rain !== null && rain > 0.2
        ? `Light rain up to ${rain.toFixed(1)} mm/h is possible over the next 24h, so pack a cute umbrella ☔.`
        : 'No significant rain is expected over the next 24h ☀️.';
    const rangeText =
      periods.minTemp !== null && periods.maxTemp !== null
        ? ` Temperatures will range between ${periods.minTemp}°C and ${periods.maxTemp}°C.`
        : '';
    const clothes =
      temp !== null && temp <= 17
        ? ' A light jacket or sweater will feel cozy, especially after sunset 🧣.'
        : '';
    return `${locationName} is currently ${temp !== null ? `${temp.toFixed(1)}°C` : 'N/A'} 🌡️ with ${bundle.weather.relative_humidity_2m ?? 'N/A'}% humidity and wind at ${wind !== null ? `${wind.toFixed(1)} km/h` : 'N/A'} 💨.${rangeText} ${rainText}${clothes}`;
  }

  if (/\b(morning|afternoon|evening|tonight|night)\b/.test(q) && !/best|when/.test(q)) {
    return `Here is the gentle breakdown for ${locationName} 🌸: Morning ${periods.morningPm25 ?? 'N/A'} µg/m³ 🌅, Afternoon ${periods.afternoonPm25 ?? 'N/A'} µg/m³ ☀️, Evening ${periods.eveningPm25 ?? 'N/A'} µg/m³ 🌆, and Night ${periods.nightPm25 ?? 'N/A'} µg/m³ 🌙.${top ? ` Overall, ${bestSlot} is your cleanest ${recommendations.duration_hours}-hour window ✨.` : ''}`;
  }

  if (/\b(window|windows|home|indoor|indoors|purifier|mask|n95|ventilation)\b/.test(q)) {
    const maskTip = isElevated
      ? ' Wearing a comfy N95 mask outdoors is a great idea right now 😷💙.'
      : ' Most people do not need a mask right now, just take care if you are sensitive 🌸.';
    return `In ${locationName} (US AQI ${aqi ?? 'N/A'}, ${category}), try keeping windows closed near peak pollution around ${formatClock12(trendInsight.peak_hour)} and open them briefly for fresh air during ${bestSlot} 🪟🌿.${maskTip}`;
  }

  if (/what is pm2\.?5|what is pm10|what is aqi|mean|explain/.test(q)) {
    return `Great question! 🌸 PM2.5 refers to tiny airborne particles smaller than 2.5 micrometers, while US AQI is a friendly 0–500 scale showing overall air cleanliness ✨. Right now in ${locationName}, PM2.5 is ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'unavailable'} and US AQI is ${aqi !== null ? Math.round(aqi) : 'unavailable'} (${category}) 🌤️.`;
  }

  if (/best|when|window|walk|run|jog|cycl|exercis|gym|sport|dog|pet|commut|office|college|out|clean|now/.test(q)) {
    if (!top) {
      return `Right now in ${locationName}, PM2.5 is ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'unavailable'}, and there aren't enough complete forecast hours yet for a ${recommendations.duration_hours}-hour window 🌸.`;
    }
    const compare =
      top.percent_better_than_avg > 0 && recommendations.baseline_24h_avg_pm25
        ? ` — ${top.percent_better_than_avg}% cleaner than today's average`
        : '';
    const altNote = alt
      ? ` Another nice option is ${formatClock12(alt.start)} to ${formatClock12(alt.end)} (${alt.average_pm25.toFixed(1)} µg/m³) 🌿.`
      : '';
    const caution = isHigh
      ? ' Since overall AQI is elevated right now, keep things gentle or consider indoor exercise 💙.'
      : '';
    return `For a ${recommendations.duration_hours}-hour outing in ${locationName}, your freshest forecast window is ${bestSlot}${compare} ✨.${altNote}${caution}`;
  }

  if (/why|high|pollut|bad|spike|wind|smog|haze/.test(q)) {
    const windNote =
      wind !== null && wind < 8
        ? `Winds are calm at ${wind.toFixed(1)} km/h, so particles linger a little longer 🍃.`
        : wind !== null
          ? `Wind speed is ${wind.toFixed(1)} km/h, helping clear the air 💨.`
          : 'Wind speed is currently unavailable.';
    const peakNote =
      trendInsight.peak_hour && trendInsight.peak_pm25 !== null
        ? ` Air looks freshest near ${formatClock12(trendInsight.lowest_hour)} (${trendInsight.lowest_pm25?.toFixed(1)} µg/m³) and highest around ${formatClock12(trendInsight.peak_hour)} (${trendInsight.peak_pm25.toFixed(1)} µg/m³) 🌤️.`
        : '';
    return `${locationName} currently has PM2.5 at ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'unavailable'} (${category}). ${windNote}${peakNote}`;
  }

  if (/trend|chang|forecast|later|tomorrow|24|hour|better|worse/.test(q)) {
    const dir =
      trendInsight.direction === 'Falling'
        ? 'Air quality looks set to gently improve over the next 24 hours ✨.'
        : trendInsight.direction === 'Rising'
          ? 'Heads up — pollution may edge higher later over the next 24 hours 🌫️.'
          : 'Air quality looks fairly steady over the next 24 hours 🌤️.';
    return `${greet}! 🌸 Right now in ${locationName}, US AQI is ${aqi !== null ? Math.round(aqi) : 'N/A'} (${category}), PM2.5 is ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'N/A'}, and temperature is ${temp !== null ? `${temp.toFixed(1)}°C` : 'N/A'}. ${dir}${top ? ` Your freshest ${recommendations.duration_hours}-hour window is ${bestSlot},` : ''} with the cleanest hour near ${formatClock12(trendInsight.lowest_hour)} (${trendInsight.lowest_pm25 ?? 'N/A'} µg/m³) 🌿.`;
  }

  return `${greet}! 🌸 In ${locationName}, air quality is ${category} (US AQI ${aqi !== null ? Math.round(aqi) : 'N/A'}, PM2.5 ${pm25 !== null ? `${pm25.toFixed(1)} µg/m³` : 'N/A'}) and it's ${temp !== null ? `${temp.toFixed(1)}°C` : 'mild'} outside.${top ? ` Your cleanest ${recommendations.duration_hours}-hour window is ${bestSlot} ✨🌿.` : ''}`;
}

export async function askPollutionAssistant(ctx: AssistantContext): Promise<AssistantResponse> {
  const lang = detectResponseLanguage(ctx.question, ctx.language ?? 'auto');
  const periods = summarizePeriods(ctx.bundle.hourly);
  const facts = buildGroundedFacts(ctx, lang, periods);
  const disclaimer = lang === 'hi' ? DISCLAIMER_HI : DISCLAIMER_EN;
  const modelId = process.env.BEDROCK_MODEL_ID?.trim();

  if (modelId) {
    try {
      const compactContext = {
        location: ctx.locationName,
        current: ctx.bundle.current,
        weather: ctx.bundle.weather,
        day_periods: periods,
        trend_analysis: ctx.trendInsight,
        recommendations: ctx.recommendations.recommendations.slice(0, 3),
        baseline_24h_avg_pm25: ctx.recommendations.baseline_24h_avg_pm25,
        ...(ctx.comparisonContext ? { two_location_comparison: ctx.comparisonContext } : {}),
      };

      const languageInstruction =
        lang === 'hi'
          ? 'The user is communicating in Hindi/Hinglish. Reply strictly in clear, natural Hindi (Devanagari script).'
          : 'Detect the user question language and reply in that exact same language (English if English, Hindi in Devanagari if Hindi, etc.).';

      const systemPrompt = [
        'You are a warm, gentle, soft-toned, caring air-quality & weather companion for families, kids, elders, commuters, and event planners.',
        ctx.userName ? `The user's first name is ${ctx.userName}. Address them warmly when natural.` : '',
        languageInstruction,
        'Use cute, friendly emojis naturally (like 🌸, 🌤️, 🌿, 😷, ✨, 🧸, 🎉, 🧣) to make the text warm and welcoming, without using markdown asterisks or bullet lists.',
        'Answer using ONLY the provided live JSON data (current air, weather, day_periods, recommendations, trend_analysis).',
        'Use 12-hour clock times (like 6:00 AM to 8:00 AM).',
        'Never invent readings or give medical diagnoses.',
        'Keep answers concise (2 to 4 short sentences).',
      ].filter(Boolean).join(' ');

      const messages: Message[] = [];
      for (const turn of (ctx.history ?? []).slice(-6)) {
        if (turn.text.trim()) {
          messages.push({
            role: turn.role,
            content: [{ text: turn.text.trim() }],
          });
        }
      }
      messages.push({
        role: 'user',
        content: [
          {
            text: `Live Data JSON:\n${JSON.stringify(compactContext)}\n\nUser Question: ${ctx.question}`,
          },
        ],
      });

      const res = await getBedrockClient().send(
        new ConverseCommand({
          modelId,
          system: [{ text: systemPrompt }],
          messages,
          inferenceConfig: { maxTokens: 350, temperature: 0.2 },
        })
      );

      const text = res.output?.message?.content
        ?.map((block) => block.text || '')
        .join('')
        .trim();

      if (text) {
        return {
          answer: text,
          language: /[\u0900-\u097F]/.test(text) ? 'hi' : lang,
          provider: 'amazon-bedrock',
          model_id: modelId,
          grounded_facts: facts,
          disclaimer,
          resolved_location: ctx.resolvedLocation,
        };
      }
    } catch (err) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          msg: 'Amazon Bedrock invocation unavailable; using deterministic grounded engine',
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }

  return {
    answer: lang === 'hi' ? answerHindiGrounded(ctx, periods) : answerEnglishGrounded(ctx, periods),
    language: lang,
    provider: 'grounded-local-engine',
    model_id: modelId ? `${modelId} (fallback)` : 'clear-air-assistant-multilingual-v3',
    grounded_facts: facts,
    disclaimer,
    resolved_location: ctx.resolvedLocation,
  };
}
