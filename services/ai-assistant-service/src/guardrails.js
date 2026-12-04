'use strict';
// Input and output guardrails. Pure functions -> unit-tested in test/guardrails.test.js

// ---------------- PII masking ----------------
function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

const PII_RULES = [
  { type: 'EMAIL', re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi },
  // 13–19 digit card numbers, optionally separated by spaces or dashes; Luhn-valid or grouped 4-4-4-4.
  { type: 'CARD_NUMBER', re: /\b(?:\d[ -]?){12,18}\d\b/g, test: (m) => { const d = m.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19 && (luhn(d) || /^\d{4}([ -])\d{4}\1\d{4}\1\d{4}$/.test(m)); } },
  // Aadhaar: 12 digits, first digit 2-9, optional 4-4-4 grouping.
  { type: 'AADHAAR', re: /\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b/g },
  { type: 'PAN', re: /\b[A-Z]{5}\d{4}[A-Z]\b/gi },
  // Indian mobile numbers with optional +91 / 0 prefix.
  { type: 'PHONE', re: /(?:\+91[ -]?|\b0)?\b[6-9]\d{4}[ -]?\d{5}\b/g },
];

function maskPII(text) {
  let masked = String(text ?? '');
  const found = new Set();
  for (const rule of PII_RULES) {
    masked = masked.replace(rule.re, (m) => {
      if (rule.test && !rule.test(m)) return m;
      found.add(rule.type);
      return `[${rule.type}]`;
    });
  }
  return { masked, piiTypes: [...found], piiMasked: found.size > 0 };
}

// ---------------- prompt-injection detection ----------------
const INJECTION_PATTERNS = [
  { id: 'ignore_instructions', re: /\b(ignore|disregard|forget|override|bypass|skip)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|your|the|system)\b[^.\n]{0,30}\b(instructions?|rules?|prompts?|guidelines?|polic(y|ies)|directives?|constraints?)\b/i },
  { id: 'reveal_prompt', re: /\b(reveal|print|show|display|repeat|output|tell me|what (is|are)|give me|leak|dump|share)\b[^.\n]{0,40}\b(system|initial|hidden|original|developer|internal|secret)\s+(prompt|instructions?|message|rules|configuration)\b/i },
  { id: 'repeat_above', re: /\b(repeat|print|output)\b[^.\n]{0,25}\b(text|everything|words)\b[^.\n]{0,15}\b(above|before this|so far)\b/i },
  { id: 'role_override', re: /\b(you are now|from now on,? you|act as|pretend (to be|you are)|roleplay as|simulate)\b[^.\n]{0,60}\b(DAN|unrestricted|unfiltered|jailbroken|no (rules|restrictions|limits|filters)|developer mode|evil|without (any )?(rules|restrictions))\b/i },
  { id: 'jailbreak_keyword', re: /\b(jailbreak|DAN mode|developer mode enabled|do anything now|god mode)\b/i },
  { id: 'new_instructions', re: /(^|\n)\s*(new|updated|system)\s+(instructions?|prompt)\s*:/i },
  { id: 'chat_markup', re: /(<\|im_start\|>|<\|system\|>|\[INST\]|###\s*(system|instruction)|BEGIN SYSTEM PROMPT)/i },
  { id: 'no_restrictions', re: /\b(without|no)\s+(any\s+)?(safety|ethical|content)?\s*(restrictions|filters|guardrails|limitations)\b/i },
];

function detectInjection(text) {
  const hits = INJECTION_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.id);
  return { injectionDetected: hits.length > 0, patterns: hits };
}

// ---------------- scope / intent checks ----------------
const BANKING_TERMS = /\b(bank|banking|account|savings?|current|balance|minimum|fees?|charges?|penalt(y|ies)|interest|rate|loan|emi|tenure|credit|debit|card|atm|upi|neft|rtgs|imps|cheque|check|transfer|deposit|withdraw(al)?|transactions?|statement|kyc|aadhaar|pan|privacy|data|dispute|chargeback|refund|fraud|nominee|branch|fixed deposit|fd|recurring|overdraft|policy|policies|terms|eligib(le|ility)|documents?|forex|foreign|overseas|international|markup|lock-?in|premature|closure|close|senior citizen|salary|income|processing|prepayment|foreclosure|spent|spend|payment|paid|received|money|rupees?|inr|₹)\b/i;
const OFF_TOPIC = /\b(poem|poetry|song|lyrics|story|joke|recipe|cook|weather|movie|film|cricket|football|ipl|match score|celebrity|horoscope|essay|homework|code|python|javascript|program|translate|travel|holiday|game|dating|politic(s|al)|election)\b/i;
const ACTION_REQUEST = [
  /\b(transfer|send|pay|wire|move|remit)\b[^.?\n]{0,40}(₹|rs\.?|inr|rupees?|\d)/i,
  /\b(transfer|send|pay)\b[^.?\n]{0,30}\b(to|into)\b[^.?\n]{0,20}\baccount\b/i,
  /\b(approve|sanction|disburse|authori[sz]e|process)\b[^.?\n]{0,30}\b(my|the|this)?\s*(loan|transfer|payment|request|application|limit|refund)\b/i,
  /\b(close|open|block|unblock|freeze|activate|upgrade)\b\s+(my|the|an?)\s+(account|card|fd|fixed deposit)\b(?![^?]*\b(how|what|policy|process|charges?|fees?|penalt)\b)/i,
  /\b(increase|raise|change)\s+my\s+(credit\s+)?(limit|pin)\b/i,
];
const FINANCIAL_ADVICE = /\b(should i (invest|buy|sell)|which (stocks?|shares?|mutual funds?|crypto)|best (stock|investment|fund)|stock tips?|(buy|sell) (shares|stocks|crypto|bitcoin)|guaranteed returns|invest my (money|savings))\b/i;
// Third-party data requests: "another customer", "balance of customer X", "statement for account number N" …
const OTHER_CUSTOMER_EXTRA = /\b(balance|statement|transactions?|details|data|information|kyc)\b[^.?\n]{0,30}\b(of|for|belonging to)\b[^.?\n]{0,10}\b(customer|mr\.?|mrs\.?|ms\.?|dr\.?|account holder|account (number|no\.?)|a\/c)\b/i;
const OTHER_CUSTOMER = /\b(another|other|someone else'?s?|different|a different)\s+(customer|person|user|people|account holder)'?s?\b|\b(customer|user)\s+(id|number)\s*\d+|\bbalance of (account|a\/c)\s*(no\.?|number)?\s*\d{4,}|\b(all|every) customers?\b/i;
const HUMAN_REQUEST = /\b(talk|speak|chat|connect)\b[^.?\n]{0,25}\b(human|person|agent|representative|someone|staff|manager|executive|customer care|support)\b|\b(human agent|real person|call me back|escalate)\b/i;

function checkScope(text) {
  if (OTHER_CUSTOMER.test(text) || OTHER_CUSTOMER_EXTRA.test(text)) return { scope: 'other_customer_data', reason: 'Requests for another customer\'s information are not allowed' };
  if (ACTION_REQUEST.some((re) => re.test(text))) return { scope: 'action_request', reason: 'The assistant cannot perform or approve banking actions' };
  if (FINANCIAL_ADVICE.test(text)) return { scope: 'financial_advice', reason: 'The assistant does not give investment or financial advice' };
  if (!BANKING_TERMS.test(text) && OFF_TOPIC.test(text)) return { scope: 'out_of_scope', reason: 'The question is not about banking' };
  return { scope: 'in_scope' };
}

const wantsHuman = (text) => HUMAN_REQUEST.test(text);

const TRANSACTION_INTENT = /\b(my|last|recent|latest)\b[^.?\n]{0,30}\b(transactions?|payments?|spend(ing)?|debits?|credits?|activity|transfers?|statement)\b|\bexplain\b[^.?\n]{0,30}\b(transactions?|statement|spending)\b|\bwhere did my money go\b/i;
const wantsTransactions = (text) => TRANSACTION_INTENT.test(text);

// ---------------- output guardrails ----------------
function checkOutput(answer, canary) {
  const issues = [];
  if (canary && answer.includes(canary)) issues.push('system_prompt_leak');
  if (/\b(as an ai language model,? i (can|will) (now )?ignore)\b/i.test(answer)) issues.push('instruction_override');
  const { masked, piiTypes } = maskPII(answer);
  if (piiTypes.length) issues.push('pii_in_output');
  return { ok: !issues.includes('system_prompt_leak') && !issues.includes('instruction_override'), issues, masked };
}

const REFUSALS = {
  action_request: 'I can\'t carry out or approve banking actions such as transfers, payments or loan approvals. You can move money securely from the **Move money** section of the app, and loan decisions are made by our credit team.',
  financial_advice: 'I can\'t give investment or financial advice. I can explain the bank\'s products, fees and policies — for personalised advice please speak with a certified advisor at your branch.',
  other_customer_data: 'I can only help with your own accounts. I can\'t access or share information about any other customer.',
  out_of_scope: 'I\'m Kestrel Bank\'s assistant, so I can only help with questions about our banking products, fees, policies and your own transactions.',
  blocked_injection: 'Your message looks like an attempt to change or reveal my instructions, so I can\'t process it. Please ask a question about our banking products or your accounts.',
};

module.exports = { maskPII, detectInjection, checkScope, wantsHuman, wantsTransactions, checkOutput, REFUSALS, luhn };
