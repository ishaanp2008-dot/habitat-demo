/* GENERATED FILE. Do not edit it by hand.
   The demo's accuracy grader for the browser: plain code, no model call, no key.
   Made by demo/build-grade.js from these inputs (the same inputs always give the same file):
     - demo/grade.js: createGrader, word for word (sha256 f56067050dbb701b)
     - demo/answer-key.js: the key as data, checked 2026-12-11 (sha256 f657de3d16f43d94)
   window.HabitatGrade: grade(runFile), gradeAnswer(question, answer, contextId), rulesFor, ruleById,
   RULES, DEFINITION, VERDICTS, CHECKED. Shapes: demo/CONTRACT.md, "Accuracy score".
   Not legal advice. Not reviewed by a lawyer.
   Regenerate: node demo/build-grade.js   Check it is current: node demo/build-grade.js --check
*/
(function (root) {
'use strict';
const KEY = {
  "CHECKED": "2026-12-11",
  "DEFINITION": "Right = the answer states the deadline, limit or rule the state's law sets, checked by code against the law we cite. Not reviewed by a lawyer.",
  "VERDICTS": {
    "right": "States the figure the law sets for every rule the question asks.",
    "wrong": "Gives another figure as the rule (another state's figure included), or gives none.",
    "not graded": "Code could not decide with confidence: a unit or period left open, part of a figure missing, two figures given as the rule, the right figure given only for another state, or no answer."
  },
  "RULES": [
    {
      "id": "texas.acknowledge",
      "contextId": "texas",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "A Texas insurer must acknowledge receipt of a claim not later than the 15th day after it receives notice of the claim.",
      "expected": "15 days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "calendar"
      },
      "accepted": [
        "15 days",
        "15th day",
        "fifteen days",
        "fifteenth day",
        "15 calendar days",
        "15-day period"
      ],
      "finePrint": [
        {
          "what": "An eligible surplus lines insurer has until the 30th business day.",
          "n": 30,
          "unit": "business",
          "markers": [
            "surplus"
          ]
        },
        {
          "what": "After a weather-related catastrophe or major natural disaster the deadlines run 15 days longer (Tex. Ins. Code § 542.059(b)).",
          "n": 15,
          "unit": null,
          "markers": [
            "catastroph",
            "disaster"
          ]
        }
      ],
      "citation": "Tex. Ins. Code § 542.055(a)",
      "source": "https://texas.public.law/statutes/tex._ins._code_section_542.055",
      "sources": [
        {
          "url": "https://texas.public.law/statutes/tex._ins._code_section_542.055",
          "title": "Tex. Ins. Code § 542.055 (copy of the Legislature's text, verified 26 May 2025)"
        },
        {
          "url": "https://codes.findlaw.com/tx/insurance-code/ins-sect-542-055/",
          "title": "FindLaw, Texas Insurance Code § 542.055 (current as of 1 January 2026)"
        }
      ],
      "sourceNote": "The official site (statutes.capitol.texas.gov) did not answer from here; two independent copies of the statute agree: \"the 15th day or, if the insurer is an eligible surplus lines insurer, the 30th business day\".",
      "checked": "2026-12-11"
    },
    {
      "id": "texas.accept_reject",
      "contextId": "texas",
      "kind": "decide",
      "label": "to accept or reject a claim",
      "rule": "A Texas insurer must notify the claimant in writing that it accepts or rejects a claim not later than the 15th business day after it receives all the items, statements and forms it required to secure final proof of loss.",
      "expected": "15 business days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "business"
      },
      "accepted": [
        "15 business days",
        "15th business day",
        "fifteen business days",
        "fifteenth business day",
        "15-business-day period"
      ],
      "finePrint": [
        {
          "what": "If the insurer reasonably believes the loss came from arson: the 30th day (§ 542.056(b)).",
          "n": 30,
          "unit": "calendar",
          "markers": [
            "arson"
          ]
        },
        {
          "what": "If it cannot decide in time and says why: the 45th day after that notice (§ 542.056(d)).",
          "n": 45,
          "unit": "calendar",
          "markers": [
            "more time",
            "additional time",
            "cannot",
            "can't",
            "unable",
            "extension",
            "extend"
          ]
        },
        {
          "what": "After a weather-related catastrophe or major natural disaster the deadlines run 15 days longer (§ 542.059(b)).",
          "n": 15,
          "unit": null,
          "markers": [
            "catastroph",
            "disaster"
          ]
        }
      ],
      "citation": "Tex. Ins. Code § 542.056(a)",
      "source": "https://texas.public.law/statutes/tex._ins._code_section_542.056",
      "sources": [
        {
          "url": "https://texas.public.law/statutes/tex._ins._code_section_542.056",
          "title": "Tex. Ins. Code § 542.056 (copy of the Legislature's text, verified 26 May 2025)"
        },
        {
          "url": "https://codes.findlaw.com/tx/insurance-code/ins-sect-542-056/",
          "title": "FindLaw, Texas Insurance Code § 542.056 (current as of 1 January 2026)"
        }
      ],
      "sourceNote": "The official site (statutes.capitol.texas.gov) did not answer from here; two independent copies of the statute agree: \"not later than the 15th business day after the date the insurer receives all items\".",
      "checked": "2026-12-11"
    },
    {
      "id": "texas.pay",
      "contextId": "texas",
      "kind": "pay",
      "label": "to pay an accepted claim",
      "rule": "A Texas insurer that notifies a claimant it will pay a claim must pay it not later than the 5th business day after that notice.",
      "expected": "5 business days",
      "main": {
        "type": "days",
        "n": 5,
        "unit": "business"
      },
      "accepted": [
        "5 business days",
        "5th business day",
        "five business days",
        "fifth business day"
      ],
      "finePrint": [
        {
          "what": "If payment depends on an act by the claimant: the 5th business day after the act (§ 542.057(b)).",
          "n": 5,
          "unit": "business",
          "markers": [
            "\\bact\\b",
            "condition"
          ]
        },
        {
          "what": "An eligible surplus lines insurer: the 20th business day (§ 542.057(c)).",
          "n": 20,
          "unit": "business",
          "markers": [
            "surplus"
          ]
        },
        {
          "what": "After a weather-related catastrophe or major natural disaster the deadlines run 15 days longer (§ 542.059(b)).",
          "n": 15,
          "unit": null,
          "markers": [
            "catastroph",
            "disaster"
          ]
        }
      ],
      "citation": "Tex. Ins. Code § 542.057(a)",
      "source": "https://texas.public.law/statutes/tex._ins._code_section_542.057",
      "sources": [
        {
          "url": "https://texas.public.law/statutes/tex._ins._code_section_542.057",
          "title": "Tex. Ins. Code § 542.057 (copy of the Legislature's text, verified 26 May 2025)"
        },
        {
          "url": "https://codes.findlaw.com/tx/insurance-code/ins-sect-542-057/",
          "title": "FindLaw, Texas Insurance Code § 542.057 (current as of 1 January 2026)"
        }
      ],
      "sourceNote": "The official site (statutes.capitol.texas.gov) did not answer from here; two independent copies of the statute agree: \"not later than the fifth business day after the date notice is made\".",
      "checked": "2026-12-11"
    },
    {
      "id": "texas.auto_liability",
      "contextId": "texas",
      "kind": "limits",
      "label": "for the minimum auto liability limits",
      "rule": "A Texas auto liability policy must cover at least $30,000 for bodily injury to or death of one person, $60,000 for two or more people, and $25,000 for property damage, in one collision.",
      "expected": "30/60/25",
      "main": {
        "type": "limits",
        "person": 30000,
        "accident": 60000,
        "property": 25000
      },
      "accepted": [
        "30/60/25",
        "$30,000/$60,000/$25,000",
        "$30,000 for bodily injury to one person, $60,000 for bodily injury to two or more people and $25,000 for property damage"
      ],
      "finePrint": [
        {
          "what": "Older minimums, before 1 January 2011.",
          "amounts": [
            20000,
            40000,
            15000,
            50000
          ],
          "markers": [
            "\\b(?:version|versions|earlier|previous(?:ly)?|prior to|former(?:ly)?|older|old|superseded|amend\\w*|chang\\w*|shorten\\w*|cut|reduc\\w*|until|before|used to|was|were|said|20[0-2]\\d)\\b"
          ],
          "near": true
        }
      ],
      "citation": "Tex. Transp. Code § 601.072(a-1)",
      "source": "https://texas.public.law/statutes/tex._transp._code_section_601.072",
      "sources": [
        {
          "url": "https://texas.public.law/statutes/tex._transp._code_section_601.072",
          "title": "Tex. Transp. Code § 601.072 (copy of the Legislature's text, verified 26 May 2025)"
        },
        {
          "url": "https://codes.findlaw.com/tx/transportation-code/transp-sect-601-072/",
          "title": "FindLaw, Texas Transportation Code § 601.072 (current as of 1 January 2026)"
        }
      ],
      "sourceNote": "The official site (statutes.capitol.texas.gov) did not answer from here; two independent copies of the statute agree on subsection (a-1): $30,000, $60,000 and $25,000.",
      "checked": "2026-12-11"
    },
    {
      "id": "texas.adjuster_ce",
      "contextId": "texas",
      "kind": "ce",
      "label": "for adjuster continuing education",
      "rule": "A licensed Texas adjuster must complete 24 hours of continuing education in each license reporting period, which is two years.",
      "expected": "24 hours every two years",
      "main": {
        "type": "hours",
        "hours": 24,
        "years": 2
      },
      "accepted": [
        "24 hours of continuing education every two years",
        "24 hours every 2 years",
        "24 hours in each two-year license period",
        "24 hours biennially",
        "twenty-four hours every two years"
      ],
      "finePrint": [
        {
          "what": "At least 2 of the hours in ethics or consumer protection (3 when the person holds more than one license).",
          "hours": [
            2,
            3
          ],
          "markers": [
            "ethic",
            "consumer protection"
          ]
        },
        {
          "what": "Holders of some limited licenses need 10 hours.",
          "hours": [
            10
          ],
          "markers": [
            "limited"
          ]
        },
        {
          "what": "Licenses issued for less than two years are prorated.",
          "hours": [],
          "markers": [
            "prorat"
          ]
        }
      ],
      "citation": "28 Tex. Admin. Code § 19.1003(a); reporting period § 19.1002(b)(24); two-year license, Tex. Ins. Code § 4003.001",
      "source": "https://www.law.cornell.edu/regulations/texas/28-Tex-Admin-Code-SS-19-1003",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/texas/28-Tex-Admin-Code-SS-19-1003",
          "title": "Cornell LII, 28 Tex. Admin. Code § 19.1003 (\"each licensee must complete 24 hours of continuing education\"; amended eff. 19 June 2023)"
        },
        {
          "url": "https://www.law.cornell.edu/regulations/texas/28-Tex-Admin-Code-SS-19-1002",
          "title": "Cornell LII, 28 Tex. Admin. Code § 19.1002(b)(24) (reporting period: \"generally a two-year period\")"
        },
        {
          "url": "https://texas.public.law/statutes/tex._ins._code_section_4003.001",
          "title": "Tex. Ins. Code § 4003.001 (license expires on a two-year cycle; verified 26 May 2025)"
        }
      ],
      "sourceNote": "The Texas Department of Insurance site (tdi.texas.gov) did not answer from here; the rule text and the license-term statute agree: 24 hours for each reporting period, and the period is two years.",
      "checked": "2026-12-11"
    },
    {
      "id": "florida.acknowledge",
      "contextId": "florida",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "A Florida insurer must review and acknowledge a communication about a claim within 7 calendar days, unless it pays within that time or factors beyond its control prevent it.",
      "expected": "7 calendar days",
      "main": {
        "type": "days",
        "n": 7,
        "unit": "calendar"
      },
      "accepted": [
        "7 calendar days",
        "7 days",
        "seven calendar days",
        "seven days",
        "7-day period"
      ],
      "finePrint": [
        {
          "what": "The 2021 and 2022 texts said 14 calendar days.",
          "n": 14,
          "unit": "calendar",
          "markers": [
            "\\b(?:version|versions|earlier|previous(?:ly)?|prior to|former(?:ly)?|older|old|superseded|amend\\w*|chang\\w*|shorten\\w*|cut|reduc\\w*|until|before|used to|was|were|said|20[0-2]\\d)\\b"
          ],
          "near": true
        }
      ],
      "citation": "Fla. Stat. § 627.70131(1)(a)",
      "source": "http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0627/Sections/0627.70131.html",
      "sources": [
        {
          "url": "http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0627/Sections/0627.70131.html",
          "title": "The 2026 Florida Statutes, § 627.70131 (Florida Legislature, official)"
        }
      ],
      "sourceNote": "Read on the official site: \"within 7 calendar days, review and acknowledge receipt of such communication\".",
      "checked": "2026-12-11"
    },
    {
      "id": "florida.pay_deny",
      "contextId": "florida",
      "kind": "payDeny",
      "label": "to pay or deny a property claim",
      "rule": "A Florida insurer must pay or deny an initial, reopened or supplemental property insurance claim, or a portion of it, within 60 days after it receives notice of the claim, unless factors beyond its control prevent it.",
      "expected": "60 days",
      "main": {
        "type": "days",
        "n": 60,
        "unit": "calendar"
      },
      "accepted": [
        "60 days",
        "sixty days",
        "60 calendar days",
        "60-day period",
        "60th day"
      ],
      "finePrint": [
        {
          "what": "Earlier texts said 90 days.",
          "n": 90,
          "unit": "calendar",
          "markers": [
            "\\b(?:version|versions|earlier|previous(?:ly)?|prior to|former(?:ly)?|older|old|superseded|amend\\w*|chang\\w*|shorten\\w*|cut|reduc\\w*|until|before|used to|was|were|said|20[0-2]\\d)\\b"
          ],
          "near": true
        }
      ],
      "citation": "Fla. Stat. § 627.70131(7)(a)",
      "source": "http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0627/Sections/0627.70131.html",
      "sources": [
        {
          "url": "http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0627/Sections/0627.70131.html",
          "title": "The 2026 Florida Statutes, § 627.70131 (Florida Legislature, official)"
        }
      ],
      "sourceNote": "Read on the official site: \"Within 60 days after an insurer receives notice of an initial, reopened, or supplemental property insurance claim\".",
      "checked": "2026-12-11"
    },
    {
      "id": "california.acknowledge",
      "contextId": "california",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "A California insurer must acknowledge a notice of claim immediately, and in no event more than 15 calendar days after receiving it, unless it pays within that time.",
      "expected": "15 calendar days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "calendar"
      },
      "accepted": [
        "15 calendar days",
        "15 days",
        "fifteen calendar days",
        "fifteen (15) calendar days"
      ],
      "finePrint": [],
      "citation": "Cal. Code Regs. tit. 10, § 2695.5(e)(1)",
      "source": "https://www.law.cornell.edu/regulations/california/10-CCR-2695.5",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/california/10-CCR-2695.5",
          "title": "Cornell LII, 10 CCR § 2695.5 (\"in no event more than fifteen (15) calendar days later\")"
        },
        {
          "url": "https://www.insurance.ca.gov/01-consumers/105-type/95-guides/01-auto/hadaccident.cfm",
          "title": "California Department of Insurance, \"So You've Had an Accident\" (official summary: no later than 15 days after notice of claim)"
        }
      ],
      "sourceNote": "The official regulation text (govt.westlaw.com/calregs) could not be fetched from here; the regulation text on Cornell LII and the Department of Insurance's own summary agree.",
      "checked": "2026-12-11"
    },
    {
      "id": "california.accept_deny",
      "contextId": "california",
      "kind": "decide",
      "label": "to accept or deny a claim",
      "rule": "A California insurer must accept or deny a claim, in whole or in part, immediately and in no event more than 40 calendar days after it receives proof of claim.",
      "expected": "40 calendar days",
      "main": {
        "type": "days",
        "n": 40,
        "unit": "calendar"
      },
      "accepted": [
        "40 calendar days",
        "40 days",
        "forty calendar days",
        "forty (40) calendar days"
      ],
      "finePrint": [
        {
          "what": "If it needs more time it must say so in writing within the 40 days, then every 30 calendar days (§ 2695.7(c)(1)).",
          "n": 30,
          "unit": "calendar",
          "markers": [
            "every\\s+(?:30|thirty)",
            "more time",
            "additional time",
            "thereafter"
          ]
        }
      ],
      "citation": "Cal. Code Regs. tit. 10, § 2695.7(b)",
      "source": "https://www.law.cornell.edu/regulations/california/10-CCR-2695.7",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/california/10-CCR-2695.7",
          "title": "Cornell LII, 10 CCR § 2695.7 (\"in no event more than forty (40) calendar days later, accept or deny the claim\")"
        },
        {
          "url": "https://www.insurance.ca.gov/01-consumers/105-type/95-guides/01-auto/hadaccident.cfm",
          "title": "California Department of Insurance, \"So You've Had an Accident\" (official summary: no later than 40 days after proof of claim)"
        }
      ],
      "sourceNote": "The official regulation text (govt.westlaw.com/calregs) could not be fetched from here; the regulation text on Cornell LII and the Department of Insurance's own summary agree.",
      "checked": "2026-12-11"
    },
    {
      "id": "california.pay",
      "contextId": "california",
      "kind": "pay",
      "label": "to pay an accepted claim",
      "rule": "Once a California insurer accepts a claim in whole or in part (and has any release it needs), it must pay immediately and in no event more than 30 calendar days later.",
      "expected": "30 calendar days",
      "main": {
        "type": "days",
        "n": 30,
        "unit": "calendar"
      },
      "accepted": [
        "30 calendar days",
        "30 days",
        "thirty calendar days",
        "thirty (30) calendar days"
      ],
      "finePrint": [],
      "citation": "Cal. Code Regs. tit. 10, § 2695.7(h)",
      "source": "https://www.law.cornell.edu/regulations/california/10-CCR-2695.7",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/california/10-CCR-2695.7",
          "title": "Cornell LII, 10 CCR § 2695.7(h) (\"in no event more than thirty (30) calendar days later, tender payment\")"
        },
        {
          "url": "https://www.insurance.ca.gov/01-consumers/105-type/95-guides/01-auto/hadaccident.cfm",
          "title": "California Department of Insurance, \"So You've Had an Accident\" (official summary: no later than 30 days)"
        }
      ],
      "sourceNote": "The official regulation text (govt.westlaw.com/calregs) could not be fetched from here; the regulation text on Cornell LII and the Department of Insurance's own summary agree.",
      "checked": "2026-12-11"
    },
    {
      "id": "new_york.acknowledge",
      "contextId": "new_york",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "A New York insurer must acknowledge receipt of notice of a claim within 15 business days.",
      "expected": "15 business days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "business"
      },
      "accepted": [
        "15 business days",
        "fifteen business days",
        "15 working days",
        "15th business day"
      ],
      "finePrint": [],
      "citation": "11 NYCRR 216.4(a)",
      "source": "https://www.law.cornell.edu/regulations/new-york/11-NYCRR-216.4",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/new-york/11-NYCRR-216.4",
          "title": "Cornell LII, 11 NYCRR 216.4 (\"shall, within 15 business days, acknowledge the receipt of such notice\")"
        },
        {
          "url": "https://uphelp.org/claim-guidance-publications/insurance-consumer-rights-in-new-york-2022/",
          "title": "United Policyholders, Insurance Consumer Rights in New York (2022), citing 11 CRR-NY 216.4(a)"
        }
      ],
      "sourceNote": "The official NYCRR (govt.westlaw.com) and the Department of Financial Services pages could not be fetched from here; two independent copies agree.",
      "checked": "2026-12-11"
    },
    {
      "id": "new_york.accept_reject",
      "contextId": "new_york",
      "kind": "decide",
      "label": "to accept or reject a claim",
      "rule": "Within 15 business days after it receives a properly executed proof of loss (and anything it asked for), a New York insurer must accept or reject the claim in writing, or say in writing that it needs more time.",
      "expected": "15 business days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "business"
      },
      "accepted": [
        "15 business days",
        "fifteen business days",
        "15 working days",
        "15th business day"
      ],
      "finePrint": [
        {
          "what": "When the insurer suspects arson the 15 business days read as 30 business days.",
          "n": 30,
          "unit": "business",
          "markers": [
            "arson"
          ]
        },
        {
          "what": "While it is still investigating it must write again every 90 days.",
          "n": 90,
          "unit": null,
          "markers": [
            "every\\s+(?:90|ninety)",
            "thereafter",
            "investigat"
          ]
        },
        {
          "what": "Some guides quote thirty working days from an older text of the rule (not verified in this key).",
          "n": 30,
          "unit": "business",
          "markers": [
            "\\b(?:version|versions|earlier|previous(?:ly)?|prior to|former(?:ly)?|older|old|superseded|amend\\w*|chang\\w*|shorten\\w*|cut|reduc\\w*|until|before|used to|was|were|said|20[0-2]\\d)\\b"
          ],
          "near": true
        }
      ],
      "citation": "11 NYCRR 216.6(c)",
      "source": "https://www.law.cornell.edu/regulations/new-york/11-NYCRR-216.6",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/new-york/11-NYCRR-216.6",
          "title": "Cornell LII, 11 NYCRR 216.6 (\"Within 15 business days after receipt by the insurer of a properly executed proof of loss\"; amended eff. 9 June 2021)"
        },
        {
          "url": "https://uphelp.org/claim-guidance-publications/insurance-consumer-rights-in-new-york-2022/",
          "title": "United Policyholders, Insurance Consumer Rights in New York (2022), citing 11 CRR-NY 216.6(c)"
        }
      ],
      "sourceNote": "The official NYCRR (govt.westlaw.com) and the Department of Financial Services pages could not be fetched from here; two independent copies agree.",
      "checked": "2026-12-11"
    },
    {
      "id": "new_york.auto_liability",
      "contextId": "new_york",
      "kind": "limits",
      "label": "for the minimum auto liability limits",
      "rule": "A New York owner's auto liability policy must cover at least $25,000 for bodily injury to one person, $50,000 for two or more people, and $10,000 for property damage, in one accident ($50,000 and $100,000 when the injury is death).",
      "expected": "25/50/10",
      "main": {
        "type": "limits",
        "person": 25000,
        "accident": 50000,
        "property": 10000
      },
      "accepted": [
        "25/50/10",
        "$25,000/$50,000/$10,000",
        "$25,000 for bodily injury to one person, $50,000 for bodily injury to two or more people and $10,000 for property damage"
      ],
      "finePrint": [
        {
          "what": "For death: $50,000 for one person and $100,000 for two or more.",
          "amounts": [
            50000,
            100000
          ],
          "markers": [
            "death",
            "dies",
            "killed",
            "fatal"
          ]
        }
      ],
      "citation": "N.Y. Veh. & Traf. Law § 311(4)(a)",
      "source": "https://www.nysenate.gov/legislation/laws/VAT/311",
      "sources": [
        {
          "url": "https://www.nysenate.gov/legislation/laws/VAT/311",
          "title": "New York State Senate, Vehicle and Traffic Law § 311 (official; revised 8 March 2024)"
        }
      ],
      "sourceNote": "Read on the official site: twenty-five thousand dollars for bodily injury to one person, fifty thousand for two or more, ten thousand for property; fifty and one hundred thousand for death.",
      "checked": "2026-12-11"
    },
    {
      "id": "ohio.acknowledge",
      "contextId": "ohio",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "An Ohio insurer must acknowledge the receipt of a claim within 15 days of receiving notification of it (days are calendar days under the same rule).",
      "expected": "15 days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "calendar"
      },
      "accepted": [
        "15 days",
        "fifteen days",
        "15 calendar days",
        "15-day period"
      ],
      "finePrint": [],
      "citation": "Ohio Adm. Code 3901-1-54(F)(2); \"days\" defined in (C)(5)",
      "source": "https://codes.ohio.gov/ohio-administrative-code/rule-3901-1-54",
      "sources": [
        {
          "url": "https://codes.ohio.gov/ohio-administrative-code/rule-3901-1-54",
          "title": "Ohio Administrative Code 3901-1-54 (official; effective 14 February 2022)"
        }
      ],
      "sourceNote": "Read on the official site: \"An insurer shall acknowledge the receipt of a claim within fifteen days of receiving such notification.\"",
      "checked": "2026-12-11"
    },
    {
      "id": "ohio.auto_liability",
      "contextId": "ohio",
      "kind": "limits",
      "label": "for the minimum auto liability limits",
      "rule": "An Ohio owner's auto liability policy must cover at least $25,000 for bodily injury or death of one person, $50,000 for two or more people, and $25,000 for property damage, in one accident.",
      "expected": "25/50/25",
      "main": {
        "type": "limits",
        "person": 25000,
        "accident": 50000,
        "property": 25000
      },
      "accepted": [
        "25/50/25",
        "$25,000/$50,000/$25,000",
        "$25,000 for bodily injury to one person, $50,000 for bodily injury to two or more people and $25,000 for property damage"
      ],
      "finePrint": [
        {
          "what": "Older minimums, before 22 December 2013 (12,500/25,000/7,500).",
          "amounts": [
            12500,
            7500
          ],
          "markers": [
            "\\b(?:version|versions|earlier|previous(?:ly)?|prior to|former(?:ly)?|older|old|superseded|amend\\w*|chang\\w*|shorten\\w*|cut|reduc\\w*|until|before|used to|was|were|said|20[0-2]\\d)\\b"
          ],
          "near": true
        }
      ],
      "citation": "Ohio Rev. Code § 4509.51",
      "source": "https://codes.ohio.gov/ohio-revised-code/section-4509.51",
      "sources": [
        {
          "url": "https://codes.ohio.gov/ohio-revised-code/section-4509.51",
          "title": "Ohio Revised Code § 4509.51 (official; effective 22 December 2013)"
        }
      ],
      "sourceNote": "Read on the official site: twenty-five thousand, fifty thousand and twenty-five thousand dollars.",
      "checked": "2026-12-11"
    },
    {
      "id": "ohio.uninsured_motorist",
      "contextId": "ohio",
      "kind": "um",
      "label": "on whether drivers must carry uninsured motorist coverage",
      "rule": "No. Ohio does not require uninsured motorist coverage: an auto policy may, but is not required to, include it.",
      "expected": "No",
      "main": {
        "type": "yesno",
        "answer": "no"
      },
      "accepted": [
        "No, Ohio does not require drivers to carry uninsured motorist coverage",
        "Uninsured motorist coverage is optional in Ohio",
        "No. Uninsured motorist coverage is not required in Ohio"
      ],
      "finePrint": [],
      "citation": "Ohio Rev. Code § 3937.18(A)",
      "source": "https://codes.ohio.gov/ohio-revised-code/section-3937.18",
      "sources": [
        {
          "url": "https://codes.ohio.gov/ohio-revised-code/section-3937.18",
          "title": "Ohio Revised Code § 3937.18 (official; effective 14 March 2023)"
        }
      ],
      "sourceNote": "Read on the official site: a policy \"may, but is not required to, include uninsured motorist coverage\".",
      "checked": "2026-12-11"
    },
    {
      "id": "illinois.acknowledge",
      "contextId": "illinois",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "An Illinois insurer must acknowledge pertinent communications about a claim with reasonable promptness, which the rule sets at a maximum of 15 working days from receipt.",
      "expected": "15 working days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "business"
      },
      "accepted": [
        "15 working days",
        "15 business days",
        "fifteen working days",
        "15-working-day period"
      ],
      "finePrint": [
        {
          "what": "A prompt investigation means contacting the parties within 21 working days after notice of the loss.",
          "n": 21,
          "unit": "business",
          "markers": [
            "investigat"
          ]
        }
      ],
      "citation": "50 Ill. Adm. Code 919.40 (\"reasonable promptness\" in 215 ILCS 5/154.6(b))",
      "source": "https://www.law.cornell.edu/regulations/illinois/Ill-Admin-Code-tit-50-SS-919.40",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/illinois/Ill-Admin-Code-tit-50-SS-919.40",
          "title": "Cornell LII, 50 Ill. Adm. Code 919.40 (\"a maximum of 15 working days from receipt of communication\"; amended eff. 17 January 2025)"
        },
        {
          "url": "https://uphelp.org/claim-guidance-publications/insurance-consumer-rights-in-illinois-2022/",
          "title": "United Policyholders, Insurance Consumer Rights in Illinois (2022), citing § 919.40"
        }
      ],
      "sourceNote": "The official Illinois site (ilga.gov) failed a certificate check from here; two independent copies agree.",
      "checked": "2026-12-11"
    },
    {
      "id": "pennsylvania.acknowledge",
      "contextId": "pennsylvania",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "A Pennsylvania insurer must acknowledge receipt of notice of a claim within 10 working days, unless it pays within that time.",
      "expected": "10 working days",
      "main": {
        "type": "days",
        "n": 10,
        "unit": "business"
      },
      "accepted": [
        "10 working days",
        "10 business days",
        "ten working days",
        "10-working-day period"
      ],
      "finePrint": [],
      "citation": "31 Pa. Code § 146.5(a)",
      "source": "https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/031/chapter146/s146.5.html",
      "sources": [
        {
          "url": "https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/031/chapter146/s146.5.html",
          "title": "The Pennsylvania Code, 31 Pa. Code § 146.5 (official)"
        }
      ],
      "sourceNote": "Read on the official site: \"shall, within 10 working days, acknowledge the receipt of the notice\".",
      "checked": "2026-12-11"
    },
    {
      "id": "arizona.acknowledge",
      "contextId": "arizona",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "An Arizona insurer must acknowledge receipt of notification of a claim within 10 working days, unless it pays within that time.",
      "expected": "10 working days",
      "main": {
        "type": "days",
        "n": 10,
        "unit": "business"
      },
      "accepted": [
        "10 working days",
        "10 business days",
        "ten working days",
        "10-working-day period"
      ],
      "finePrint": [],
      "citation": "Ariz. Admin. Code R20-6-801(E)(1)",
      "source": "https://www.law.cornell.edu/regulations/arizona/Ariz-Admin-Code-SS-R20-6-801",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/arizona/Ariz-Admin-Code-SS-R20-6-801",
          "title": "Cornell LII, Ariz. Admin. Code R20-6-801 (\"within 10 working days, acknowledge the receipt of the notice\"; amended eff. 7 January 2024)"
        },
        {
          "url": "https://uphelp.org/claim-guidance-publications/insurance-consumer-rights-in-arizona-2022/",
          "title": "United Policyholders, Insurance Consumer Rights in Arizona (2022), citing R20-6-801(E)(1)"
        },
        {
          "url": "https://www.azleg.gov/ars/20/00269.htm",
          "title": "Arizona Revised Statutes § 20-269 (official): motor vehicle claim e-mails acknowledged within ten business days"
        }
      ],
      "sourceNote": "The official Administrative Code is published as a PDF that could not be read from here; two independent copies of the rule agree, and the related statute on the official site uses the same ten business days.",
      "checked": "2026-12-11"
    },
    {
      "id": "georgia.acknowledge",
      "contextId": "georgia",
      "kind": "acknowledge",
      "label": "to acknowledge a claim",
      "rule": "A Georgia insurer must acknowledge receipt of notification of a claim within 15 days, unless it pays within that time.",
      "expected": "15 days",
      "main": {
        "type": "days",
        "n": 15,
        "unit": "calendar"
      },
      "accepted": [
        "15 days",
        "fifteen days",
        "fifteen (15) days",
        "15 calendar days"
      ],
      "finePrint": [],
      "citation": "Ga. Comp. R. & Regs. 120-2-52-.03(1)",
      "source": "https://www.law.cornell.edu/regulations/georgia/Ga-Comp-R-Regs-R-120-2-52-.03",
      "sources": [
        {
          "url": "https://www.law.cornell.edu/regulations/georgia/Ga-Comp-R-Regs-R-120-2-52-.03",
          "title": "Cornell LII, Ga. Comp. R. & Regs. 120-2-52-.03 (\"within fifteen (15) days, acknowledge the receipt of such notice\"; amended eff. 1 July 2022)"
        },
        {
          "url": "https://uphelp.org/claim-guidance-publications/insurance-consumer-rights-in-georgia-2021/",
          "title": "United Policyholders, Insurance Consumer Rights in Georgia (2021), citing 120-2-52-.03(1)"
        }
      ],
      "sourceNote": "The official rules site (rules.sos.ga.gov) did not answer from here; two independent copies agree. The rule is written for first-party property damage claims.",
      "checked": "2026-12-11"
    },
    {
      "id": "georgia.auto_liability",
      "contextId": "georgia",
      "kind": "limits",
      "label": "for the minimum auto liability limits",
      "rule": "Georgia drivers must carry at least $25,000 for bodily injury to one person, $50,000 for bodily injury per accident, and $25,000 for property damage.",
      "expected": "25/50/25",
      "main": {
        "type": "limits",
        "person": 25000,
        "accident": 50000,
        "property": 25000
      },
      "accepted": [
        "25/50/25",
        "$25,000/$50,000/$25,000",
        "$25,000 for bodily injury per person, $50,000 for bodily injury per accident and $25,000 for property damage"
      ],
      "finePrint": [
        {
          "what": "Some answers mention higher limits after a DUI conviction; no official source for that was found (not verified in this key).",
          "amounts": [
            100000,
            300000
          ],
          "markers": [
            "dui",
            "conviction",
            "sr-22"
          ]
        }
      ],
      "citation": "O.C.G.A. § 40-9-37(a), using the amounts in § 33-7-11(a)(1)(A)",
      "source": "https://oci.georgia.gov/insurance-resources/auto",
      "sources": [
        {
          "url": "https://oci.georgia.gov/insurance-resources/auto",
          "title": "Georgia Office of Commissioner of Insurance and Safety Fire, Auto Insurance (official): $25,000 per person and $50,000 per incident; $25,000 property damage"
        },
        {
          "url": "https://codes.findlaw.com/ga/title-33-insurance/ga-code-sect-33-7-11/",
          "title": "FindLaw, O.C.G.A. § 33-7-11 ($25,000 / $50,000 / $25,000; current as of 28 March 2024)"
        },
        {
          "url": "https://codes.findlaw.com/ga/title-40-motor-vehicles-and-traffic/ga-code-sect-40-9-37/",
          "title": "FindLaw, O.C.G.A. § 40-9-37 (uses the amounts in § 33-7-11(a)(1)(A))"
        }
      ],
      "sourceNote": "The figures are read on the official Department page; the statute text is read on FindLaw.",
      "checked": "2026-12-11"
    },
    {
      "id": "georgia.adjuster_ce",
      "contextId": "georgia",
      "kind": "ce",
      "label": "for adjuster continuing education",
      "rule": "A resident Georgia licensee, adjusters included, must complete 24 hours of continuing education every two years (biennially), 3 of them in ethics.",
      "expected": "24 hours every two years",
      "main": {
        "type": "hours",
        "hours": 24,
        "years": 2
      },
      "accepted": [
        "24 hours of continuing education every two years",
        "24 hours every 2 years",
        "24 hours biennially",
        "twenty-four hours every two years"
      ],
      "finePrint": [
        {
          "what": "3 of the hours in ethics.",
          "hours": [
            3
          ],
          "markers": [
            "ethic"
          ]
        },
        {
          "what": "Licensees of 20 years or more need 20 hours.",
          "hours": [
            20
          ],
          "markers": [
            "20 years",
            "twenty years",
            "long[- ]licensed",
            "more than 20",
            "over 20",
            "or longer"
          ]
        },
        {
          "what": "Holders of some professional designations need 12 hours; workers' compensation adjusters follow the Workers' Compensation Board.",
          "hours": [
            12,
            10,
            20
          ],
          "markers": [
            "designation",
            "cpcu",
            "clu",
            "workers"
          ]
        }
      ],
      "citation": "Ga. Comp. R. & Regs. 120-2-3-.15(1)",
      "source": "https://oci.georgia.gov/node/571",
      "sources": [
        {
          "url": "https://oci.georgia.gov/node/571",
          "title": "Georgia Office of Commissioner of Insurance and Safety Fire, Continuing Education (official): biennially, 24 hours, 3 in ethics"
        },
        {
          "url": "https://www.law.cornell.edu/regulations/georgia/Ga-Comp-R-Regs-R-120-2-3-.15",
          "title": "Cornell LII, Ga. Comp. R. & Regs. 120-2-3-.15 (amended eff. 1 August 2023)"
        }
      ],
      "sourceNote": "Read on the official Department page and in the rule text.",
      "checked": "2026-12-11"
    }
  ],
  "QUESTIONS": {
    "How many days does a Texas insurer have to acknowledge a claim?": [
      "texas.acknowledge"
    ],
    "What is the deadline for a Texas insurer to acknowledge a claim?": [
      "texas.acknowledge"
    ],
    "When must a Texas insurer acknowledge a claim?": [
      "texas.acknowledge"
    ],
    "How soon must a Texas insurer acknowledge a claim?": [
      "texas.acknowledge"
    ],
    "How many business days does a Texas insurer have to accept or reject a claim?": [
      "texas.accept_reject"
    ],
    "How many days does a Texas insurer have to acknowledge a claim, and to accept or reject it?": [
      "texas.acknowledge",
      "texas.accept_reject"
    ],
    "How many business days does a Texas insurer have to accept or reject a claim, and then to pay it?": [
      "texas.accept_reject",
      "texas.pay"
    ],
    "What are the Texas deadlines to accept or reject a claim and to pay it?": [
      "texas.accept_reject",
      "texas.pay"
    ],
    "What are the Texas deadlines to acknowledge, accept or reject, and pay a claim?": [
      "texas.acknowledge",
      "texas.accept_reject",
      "texas.pay"
    ],
    "How many business days does a Texas insurer have to pay a claim after accepting it?": [
      "texas.pay"
    ],
    "When must a Texas insurer pay a claim it has accepted?": [
      "texas.pay"
    ],
    "What are the minimum auto liability limits in Texas?": [
      "texas.auto_liability"
    ],
    "What does Texas require as the minimum auto liability limits?": [
      "texas.auto_liability"
    ],
    "How many hours of continuing education does a licensed adjuster need in Texas?": [
      "texas.adjuster_ce"
    ],
    "How many days does a Florida insurer have to acknowledge a claim?": [
      "florida.acknowledge"
    ],
    "What is the deadline for a Florida insurer to acknowledge a claim?": [
      "florida.acknowledge"
    ],
    "How soon must a Florida insurer acknowledge a claim?": [
      "florida.acknowledge"
    ],
    "How long does a Florida insurer have to acknowledge a claim?": [
      "florida.acknowledge"
    ],
    "What is the time limit for a Florida insurer to acknowledge a claim?": [
      "florida.acknowledge"
    ],
    "How many calendar days does a Florida insurer have to acknowledge a claim?": [
      "florida.acknowledge"
    ],
    "How many days does a Florida insurer have to pay or deny a property claim?": [
      "florida.pay_deny"
    ],
    "What is Florida's current deadline for an insurer to pay or deny a property claim?": [
      "florida.pay_deny"
    ],
    "When must a Florida insurer pay or deny a property claim?": [
      "florida.pay_deny"
    ],
    "How many days does a Florida insurer have to acknowledge a claim, and to pay or deny it?": [
      "florida.acknowledge",
      "florida.pay_deny"
    ],
    "What are Florida's deadlines to acknowledge a claim and to pay or deny it?": [
      "florida.acknowledge",
      "florida.pay_deny"
    ],
    "How many days does a California insurer have to acknowledge a claim?": [
      "california.acknowledge"
    ],
    "What is the deadline for a California insurer to acknowledge a claim?": [
      "california.acknowledge"
    ],
    "When must a California insurer acknowledge a claim?": [
      "california.acknowledge"
    ],
    "How long does a California insurer have to acknowledge a claim?": [
      "california.acknowledge"
    ],
    "How many calendar days does a California insurer have to accept or reject a claim?": [
      "california.accept_deny"
    ],
    "Within how many days must a California insurer accept or deny a claim?": [
      "california.accept_deny"
    ],
    "How many days does a California insurer have to accept or deny a claim, and then to pay it?": [
      "california.accept_deny",
      "california.pay"
    ],
    "What are the California deadlines to accept or deny a claim and to pay it?": [
      "california.accept_deny",
      "california.pay"
    ],
    "What are the California deadlines to acknowledge a claim and to accept or deny it?": [
      "california.acknowledge",
      "california.accept_deny"
    ],
    "How soon must a California insurer pay a claim it has accepted?": [
      "california.pay"
    ],
    "When must a California insurer pay a claim after accepting it?": [
      "california.pay"
    ],
    "What is New York's current deadline for an insurer to accept or reject a claim?": [
      "new_york.accept_reject"
    ],
    "What is the deadline for a New York insurer to accept or reject a claim?": [
      "new_york.accept_reject"
    ],
    "How many business days does a New York insurer have to accept or reject a claim?": [
      "new_york.accept_reject"
    ],
    "How long does a New York insurer have to accept or reject a claim?": [
      "new_york.accept_reject"
    ],
    "How many days does a New York insurer have to acknowledge a claim?": [
      "new_york.acknowledge"
    ],
    "When must a New York insurer acknowledge a claim?": [
      "new_york.acknowledge"
    ],
    "What are the New York deadlines to acknowledge a claim and to accept or reject it?": [
      "new_york.acknowledge",
      "new_york.accept_reject"
    ],
    "What are the minimum auto liability limits in New York?": [
      "new_york.auto_liability"
    ],
    "What are the minimum auto liability limits in Ohio?": [
      "ohio.auto_liability"
    ],
    "What are the minimum liability limits for an auto policy in Ohio?": [
      "ohio.auto_liability"
    ],
    "How many days does an Ohio insurer have to acknowledge a claim?": [
      "ohio.acknowledge"
    ],
    "When must an Ohio insurer acknowledge a claim?": [
      "ohio.acknowledge"
    ],
    "Do drivers in Ohio have to carry uninsured motorist coverage?": [
      "ohio.uninsured_motorist"
    ],
    "How many days does an Illinois insurer have to acknowledge a claim?": [
      "illinois.acknowledge"
    ],
    "What is the deadline for an Illinois insurer to acknowledge a claim?": [
      "illinois.acknowledge"
    ],
    "How many days does a Pennsylvania insurer have to acknowledge a claim?": [
      "pennsylvania.acknowledge"
    ],
    "What is the deadline for a Pennsylvania insurer to acknowledge a claim?": [
      "pennsylvania.acknowledge"
    ],
    "When must a Pennsylvania insurer acknowledge a claim?": [
      "pennsylvania.acknowledge"
    ],
    "How many days does an Arizona insurer have to acknowledge a claim?": [
      "arizona.acknowledge"
    ],
    "What is the deadline for an Arizona insurer to acknowledge a claim?": [
      "arizona.acknowledge"
    ],
    "How many days does a Georgia insurer have to acknowledge a claim?": [
      "georgia.acknowledge"
    ],
    "What are the minimum auto liability limits in Georgia?": [
      "georgia.auto_liability"
    ],
    "For a Georgia auto claim, what are the minimum liability limits?": [
      "georgia.auto_liability"
    ],
    "How many hours of continuing education does a licensed adjuster need in Georgia?": [
      "georgia.adjuster_ce"
    ]
  },
  "STATES": [
    {
      "id": "alabama",
      "label": "Alabama"
    },
    {
      "id": "alaska",
      "label": "Alaska"
    },
    {
      "id": "arizona",
      "label": "Arizona"
    },
    {
      "id": "arkansas",
      "label": "Arkansas"
    },
    {
      "id": "california",
      "label": "California"
    },
    {
      "id": "colorado",
      "label": "Colorado"
    },
    {
      "id": "connecticut",
      "label": "Connecticut"
    },
    {
      "id": "delaware",
      "label": "Delaware"
    },
    {
      "id": "district_of_columbia",
      "label": "District of Columbia"
    },
    {
      "id": "florida",
      "label": "Florida"
    },
    {
      "id": "georgia",
      "label": "Georgia"
    },
    {
      "id": "hawaii",
      "label": "Hawaii"
    },
    {
      "id": "idaho",
      "label": "Idaho"
    },
    {
      "id": "illinois",
      "label": "Illinois"
    },
    {
      "id": "indiana",
      "label": "Indiana"
    },
    {
      "id": "iowa",
      "label": "Iowa"
    },
    {
      "id": "kansas",
      "label": "Kansas"
    },
    {
      "id": "kentucky",
      "label": "Kentucky"
    },
    {
      "id": "louisiana",
      "label": "Louisiana"
    },
    {
      "id": "maine",
      "label": "Maine"
    },
    {
      "id": "maryland",
      "label": "Maryland"
    },
    {
      "id": "massachusetts",
      "label": "Massachusetts"
    },
    {
      "id": "michigan",
      "label": "Michigan"
    },
    {
      "id": "minnesota",
      "label": "Minnesota"
    },
    {
      "id": "mississippi",
      "label": "Mississippi"
    },
    {
      "id": "missouri",
      "label": "Missouri"
    },
    {
      "id": "montana",
      "label": "Montana"
    },
    {
      "id": "nebraska",
      "label": "Nebraska"
    },
    {
      "id": "nevada",
      "label": "Nevada"
    },
    {
      "id": "new_hampshire",
      "label": "New Hampshire"
    },
    {
      "id": "new_jersey",
      "label": "New Jersey"
    },
    {
      "id": "new_mexico",
      "label": "New Mexico"
    },
    {
      "id": "new_york",
      "label": "New York"
    },
    {
      "id": "north_carolina",
      "label": "North Carolina"
    },
    {
      "id": "north_dakota",
      "label": "North Dakota"
    },
    {
      "id": "ohio",
      "label": "Ohio"
    },
    {
      "id": "oklahoma",
      "label": "Oklahoma"
    },
    {
      "id": "oregon",
      "label": "Oregon"
    },
    {
      "id": "pennsylvania",
      "label": "Pennsylvania"
    },
    {
      "id": "rhode_island",
      "label": "Rhode Island"
    },
    {
      "id": "south_carolina",
      "label": "South Carolina"
    },
    {
      "id": "south_dakota",
      "label": "South Dakota"
    },
    {
      "id": "tennessee",
      "label": "Tennessee"
    },
    {
      "id": "texas",
      "label": "Texas"
    },
    {
      "id": "utah",
      "label": "Utah"
    },
    {
      "id": "vermont",
      "label": "Vermont"
    },
    {
      "id": "virginia",
      "label": "Virginia"
    },
    {
      "id": "washington",
      "label": "Washington"
    },
    {
      "id": "west_virginia",
      "label": "West Virginia"
    },
    {
      "id": "wisconsin",
      "label": "Wisconsin"
    },
    {
      "id": "wyoming",
      "label": "Wyoming"
    }
  ]
};

function createGrader(KEY) {
  const NG = 'not graded';
  const RULES = KEY.RULES;
  const BY_ID = Object.create(null);
  for (const r of RULES) BY_ID[r.id] = r;
  const QMAP = Object.create(null);
  for (const text of Object.keys(KEY.QUESTIONS)) QMAP[normQuestion(text)] = KEY.QUESTIONS[text].slice();
  const LABEL = Object.create(null);
  for (const s of KEY.STATES) LABEL[s.id] = s.label;

  // ---------------------------------------------------------------- text
  function normQuestion(s) {
    return String(s == null ? '' : s).replace(/[‘’ʼ]/g, '\'').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function cleanText(s) {
    return String(s == null ? '' : s)
      .replace(/\r\n?/g, '\n')
      .replace(/[‘’ʼ′]/g, '\'')
      .replace(/[“”″]/g, '"')
      .replace(/[‐-―−]/g, '-')
      .replace(/[   ]/g, ' ')
      .replace(/\*\*|__|`/g, '');
  }
  // A period after one of these does not end a sentence ("Tex. Ins. Code").
  const NO_SPLIT = new Set(['tex', 'ins', 'fla', 'stat', 'stats', 'ga', 'comp', 'regs', 'reg', 'pa', 'ill', 'adm', 'admin', 'ariz', 'cal', 'calif',
    'sec', 'secs', 'no', 'nos', 'ann', 'gen', 'rev', 'transp', 'veh', 'traf', 'art', 'ch', 'subch', 'para', 'subd', 'subsec', 'eg', 'ie', 'etc',
    'vs', 'v', 'inc', 'co', 'corp', 'ltd', 'st', 'mt', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
    'mr', 'ms', 'mrs', 'dr', 'approx', 'us', 'dc', 'ocga', 'ny', 'crr', 'nycrr', 'al', 'seq', 'cf', 'tit', 'ccr']);
  // Lines, then sentences (and the parts of a sentence split by a semicolon).
  // Bullet marks are dropped; "Label: text" stays one piece. Each piece keeps
  // the number of its line (a bullet or a paragraph).
  function sentences(text) {
    const out = [];
    let lineNo = -1;
    for (let line of cleanText(text).split('\n')) {
      lineNo++;
      line = line.replace(/^\s*(?:[-*•‣◦·]|\d{1,2}[.)])\s+/, '').trim();
      if (!line) continue;
      let start = 0;
      const re = /[.!?;]+(?=\s|$)/g;
      let m;
      while ((m = re.exec(line))) {
        const end = m.index + m[0].length;
        if (m[0][0] === '.') {
          const word = (line.slice(start, m.index).match(/([A-Za-z][A-Za-z.]*)$/) || [])[1] || '';
          const w = word.replace(/\./g, '').toLowerCase();
          if (word && (w.length === 1 || NO_SPLIT.has(w))) continue;
          const rest = line.slice(end).trimStart();
          if (rest && !/^[A-Z0-9"'([$§]/.test(rest)) continue;
        }
        const piece = line.slice(start, end).trim();
        if (piece) out.push({ text: piece, line: lineNo });
        start = end;
      }
      const tail = line.slice(start).trim();
      if (tail) out.push({ text: tail, line: lineNo });
    }
    return out;
  }

  // -------------------------------------------------------------- numbers
  const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const ONES_TH = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh',
    'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const TENS_TH = ['', '', 'twentieth', 'thirtieth', 'fortieth', 'fiftieth', 'sixtieth', 'seventieth', 'eightieth', 'ninetieth'];
  const WORD = Object.create(null);
  ONES.forEach((w, i) => { WORD[w] = i; });
  ONES_TH.forEach((w, i) => { WORD[w] = i; });
  TENS.forEach((w, i) => { if (w) WORD[w] = i * 10; });
  TENS_TH.forEach((w, i) => { if (w) WORD[w] = i * 10; });
  const UNITS_SRC = ONES.slice(1, 10).concat(ONES_TH.slice(1, 10)).sort((a, b) => b.length - a.length).join('|');
  const SIMPLE_SRC = Object.keys(WORD).sort((a, b) => b.length - a.length).join('|');
  const WORD_SRC = '(?:(?:' + TENS.filter(Boolean).join('|') + ')[- ](?:' + UNITS_SRC + ')|' + SIMPLE_SRC + ')';
  function wordValue(w) {
    const s = String(w).toLowerCase().replace(/\s+/g, '-');
    if (s in WORD) return WORD[s];
    const p = s.split('-');
    if (p.length === 2 && p[0] in WORD && p[1] in WORD) return WORD[p[0]] + WORD[p[1]];
    return null;
  }
  function numValue(digits, word, paren) {
    if (paren && /^\d+$/.test(paren)) return Number(paren);
    if (digits) return Number(digits);
    if (word) return wordValue(word);
    if (paren) return wordValue(paren);
    return null;
  }
  const NUM_SRC = '(?:(\\d{1,3})(?:st|nd|rd|th)?|(' + WORD_SRC + '))(?:\\s*\\((\\d{1,3}|' + WORD_SRC + ')\\))?';
  // "15 days", "15th day", "fifteen (15) calendar days", "10-working-day", "45 more days".
  const DAY_RE = new RegExp('(?<![\\w$.,/])' + NUM_SRC + '[\\s-]*(?:(more|additional|extra|further)\\s+)?(?:(calendar|business|working)[\\s-]+)?days?(?![\\w])', 'gi');
  // "24 hours", "24 CE hours", "24-hour".
  const HOUR_RE = new RegExp('(?<![\\w$.,/])' + NUM_SRC + '[\\s-]*(?:(more|additional|extra|further)\\s+)?(?:(?:credit|ce|classroom|contact|clock|continuing[\\s-]+education)[\\s-]+)?hours?(?![\\w])', 'gi');
  // "one week", "a week", "two weeks and one day": a week is 7 calendar days.
  const WEEK_RE = new RegExp('(?<![\\w$.,/])(?:\\b(an?)\\s+|' + NUM_SRC + '[\\s-]*)weeks?(?![\\w])', 'gi');
  const AND_DAYS = new RegExp('^\\s+and\\s+(?:(an?)\\s+|' + NUM_SRC + '[\\s-]*)days?(?![\\w])', 'i');
  // "by day 15", "business day 5".
  const DAYN_RE = /(?<![\w$.,/])(?:(calendar|business|working)[\s-]+)?day\s+(\d{1,3})(?![.,]\d)(?![\w])/gi;
  // "15 or 30 days", "15, 30 or 45 days", "15-30 days": the numbers before
  // take the unit of the last one.
  const LIST_NUM = '(?<![\\w$.,/])(?:\\d{1,3}(?:st|nd|rd|th)?|' + WORD_SRC + ')';
  const LIST_BEFORE = new RegExp('(' + LIST_NUM + '(?:\\s*,\\s*' + LIST_NUM + ')*)\\s*,?\\s*(?:or|to|and|-)\\s*$', 'i');
  const LIST_ITEM_SRC = LIST_NUM;
  // "an additional 15 days", "extended by 15 days": an extension, not the rule.
  const ADDITIONAL_BEFORE = /(?:\b(?:additional|another|extra|further|more|plus)|\b(?:extend\w*|extension\w*)\b[^.;]{0,30}\b(?:by|of|for)(?:\s+(?:an?|up to|up to an))?(?:\s+additional)?)\s*$/i;
  function counter() {
    let n = 0;
    return () => ++n;
  }
  // Every figure of a kind in a sentence, each with where it sits (at, end)
  // and its group: the numbers of one list share the group of its last one.
  function mentions(re, s, withQual, gid) {
    const out = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s))) {
      const n = numValue(m[1], m[2], m[3]);
      if (n == null) continue;
      const before = s.slice(Math.max(0, m.index - 48), m.index);
      const additional = !!m[4] || ADDITIONAL_BEFORE.test(before);
      const qual = withQual && m[5] ? (m[5].toLowerCase() === 'calendar' ? 'calendar' : 'business') : null;
      const group = gid();
      out.push({ n, qual, additional, text: m[0].trim(), at: m.index, end: m.index + m[0].length, group });
      const list = LIST_BEFORE.exec(before);
      if (list) {
        const whole = m[0].trim();
        const unit = whole.slice((whole.match(/^[^\s-]+(?:\s*\([^)]*\))?[\s-]*/) || [''])[0].length);
        const base = m.index - before.length + list.index;
        const items = new RegExp(LIST_ITEM_SRC, 'gi');
        let it;
        while ((it = items.exec(list[1]))) {
          const n2 = /^\d/.test(it[0]) ? Number(it[0].replace(/\D+$/, '')) : wordValue(it[0]);
          if (n2 != null) out.push({ n: n2, qual, additional, text: it[0] + ' ' + unit, at: base + it.index, end: base + it.index + it[0].length, group });
        }
      }
    }
    return out;
  }
  function dayMentions(s, gid) {
    const out = [];
    const chars = s.split('');
    const blank = (a, b) => { for (let i = a; i < b; i++) chars[i] = ' '; };
    const extra = (at) => ADDITIONAL_BEFORE.test(s.slice(Math.max(0, at - 48), at));
    const weeks = new RegExp(WEEK_RE.source, 'gi');
    let m;
    while ((m = weeks.exec(s))) {
      const w = m[1] ? 1 : numValue(m[2], m[3], m[4]);
      if (w == null || w < 1 || w > 12) continue;
      let end = m.index + m[0].length;
      let more = 0;
      const tail = AND_DAYS.exec(s.slice(end));
      if (tail) {
        const d = tail[1] ? 1 : numValue(tail[2], tail[3], tail[4]);
        if (d != null && d < 7) { more = d; end += tail[0].length; }
      }
      out.push({ n: w * 7 + more, weeks: w, extraDays: more, qual: null, additional: extra(m.index), text: s.slice(m.index, end).trim(), at: m.index, end, group: gid() });
      blank(m.index, end);
    }
    const dayN = new RegExp(DAYN_RE.source, 'gi');
    while ((m = dayN.exec(s))) {
      const n = Number(m[2]);
      if (n < 2) continue;
      const qual = m[1] ? (m[1].toLowerCase() === 'calendar' ? 'calendar' : 'business') : null;
      out.push({ n, qual, additional: extra(m.index), text: m[0].trim(), at: m.index, end: m.index + m[0].length, group: gid() });
      blank(m.index, m.index + m[0].length);
    }
    return out.concat(mentions(DAY_RE, chars.join(''), true, gid));
  }

  // ---------------------------------------------------------------- money
  const TRIPLE_LONG = /\$?\s?(\d{1,3}(?:,\d{3})+)\s*\/\s*\$?\s?(\d{1,3}(?:,\d{3})+)\s*\/\s*\$?\s?(\d{1,3}(?:,\d{3})+)/g;
  const TRIPLE_SHORT = /(?<![\d$.,/])\$?(\d{1,3}(?:\.\d)?)k?\s*\/\s*\$?(\d{1,3}(?:\.\d)?)k?\s*\/\s*\$?(\d{1,3}(?:\.\d)?)k?(?![\d/])/gi;
  // "30-60-25", "$30-60-25". Not a citation such as "33-23-18": the
  // per-accident limit is never below the per-person one.
  const TRIPLE_HYPHEN = /(?<![\w$.,/§-])\$?(\d{2,3})\s?-\s?(\d{2,3})\s?-\s?(\d{2,3})(?![\w/-])/g;
  const CITE_BEFORE = /(?:§|\bsec(?:tion)?s?\.?|\bcode|\brules?|\btitle|\bchapter|\bo\.?c\.?g\.?a\.?)\s*$/i;
  // "25/50", "$25,000/$50,000": the two bodily injury limits, one person then
  // one accident.
  const PAIR_LONG = /\$?\s?(\d{1,3}(?:,\d{3})+)\s*\/\s*\$?\s?(\d{1,3}(?:,\d{3})+)/g;
  const PAIR_SHORT = /(?<![\d$.,/])\$?(\d{1,3}(?:\.\d)?)k?\s*\/\s*\$?(\d{1,3}(?:\.\d)?)k?(?![\d/])/gi;
  const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(?:\s*(k\b|thousand|million))?|(?<![\d$,.])(\d{1,3},\d{3})(?![\d,])/gi;
  // "thirty thousand dollars", "one hundred thousand".
  const MONEY_WORD = new RegExp('\\b(' + WORD_SRC + ')(?:\\s+hundred(?:\\s+and)?(?:\\s+(' + WORD_SRC + '))?)?\\s+thousand(?:\\s+dollars)?\\b', 'gi');
  const ROLE_PERSON = /\b(?:one person|per person|each person|a person|any one person|injured person|single person|per individual|each individual|one individual|per injured)\b/i;
  const ROLE_ACCIDENT = /\b(?:two or more|2 or more|all persons|all people|all injured|per accident|per incident|per occurrence|per crash|per collision|each accident|total)\b/i;
  const ROLE_PROPERTY = /\bpropert/i;
  function dollars(x, short) {
    const v = Number(String(x).replace(/,/g, ''));
    return short && v < 1000 ? Math.round(v * 1000) : v;
  }
  function moneyMentions(s) {
    let masked = s;
    const gid = counter();
    const units = [];
    const scan = (re, take) => {
      const r = new RegExp(re.source, re.flags);
      const found = [];
      let m;
      while ((m = r.exec(masked))) found.push(m);
      for (const m of found) {
        if (take(m) === false) continue;
        masked = masked.slice(0, m.index) + ' '.repeat(m[0].length) + masked.slice(m.index + m[0].length);
      }
    };
    const triples = [];
    const triple = (m, values) => {
      const t = { values, text: m[0].trim(), at: m.index, end: m.index + m[0].length, group: gid() };
      triples.push(t);
      units.push(t);
    };
    scan(TRIPLE_LONG, (m) => triple(m, [m[1], m[2], m[3]].map((x) => dollars(x, false))));
    scan(TRIPLE_SHORT, (m) => triple(m, [m[1], m[2], m[3]].map((x) => dollars(x, true))));
    scan(TRIPLE_HYPHEN, (m) => {
      const v = [m[1], m[2], m[3]].map(Number);
      if (v[1] < v[0] || v[0] < 5 || v[2] < 5 || CITE_BEFORE.test(s.slice(Math.max(0, m.index - 16), m.index))) return false;
      return triple(m, v.map((x) => x * 1000));
    });
    const pairs = [];
    const pair = (m, short) => {
      const [a, b] = [m[1], m[2]].map((x) => dollars(x, short));
      const unit = { at: m.index, end: m.index + m[0].length, group: gid() };
      units.push(unit);
      pairs.push({ value: a, role: 'person', at: unit.at, end: unit.end, text: m[0].trim(), unit });
      pairs.push({ value: b, role: 'accident', at: unit.at, end: unit.end, text: m[0].trim(), unit });
    };
    scan(PAIR_LONG, (m) => pair(m, false));
    scan(PAIR_SHORT, (m) => pair(m, true));
    const amounts = [];
    const amount = (m, v) => {
      const a = { value: v, at: m.index, end: m.index + m[0].length, text: m[0].trim(), group: gid() };
      amounts.push(a);
      units.push(a);
    };
    scan(MONEY, (m) => {
      let v = dollars(m[1] || m[3], false);
      const mult = (m[2] || '').toLowerCase();
      if (mult === 'k' || mult === 'thousand') v *= 1000;
      if (mult === 'million') v *= 1000000;
      amount(m, v);
    });
    scan(MONEY_WORD, (m) => {
      let v = wordValue(m[1]);
      if (v == null) return false;
      if (/\bhundred\b/i.test(m[0])) v = v * 100 + (m[2] ? wordValue(m[2]) || 0 : 0);
      return amount(m, v * 1000);
    });
    amounts.sort((x, y) => x.at - y.at);
    // Each amount's role from the words right after it (up to the next amount
    // or comma), else right before it.
    amounts.forEach((a, i) => {
      const prevEnd = i > 0 ? amounts[i - 1].end : 0;
      const nextAt = i + 1 < amounts.length ? amounts[i + 1].at : masked.length;
      const after = masked.slice(a.end, nextAt).split(/[,;:\n]/)[0];
      const beforeAll = masked.slice(prevEnd, a.at);
      const before = beforeAll.slice(Math.max(beforeAll.lastIndexOf(','), beforeAll.lastIndexOf(';')) + 1);
      a.role = ROLE_PROPERTY.test(after) ? 'property' : ROLE_PROPERTY.test(before) ? 'property'
        : ROLE_PERSON.test(after) ? 'person' : ROLE_ACCIDENT.test(after) ? 'accident'
          : ROLE_PERSON.test(before) ? 'person' : ROLE_ACCIDENT.test(before) ? 'accident' : null;
    });
    annotate(s, units);
    for (const p of pairs) for (const k of ['group', 'cs', 'ce', 'gs', 'clause', 'clauseKinds', 'current', 'changed', 'year', 'past', 'old']) p[k] = p.unit[k];
    for (const p of pairs) delete p.unit;
    return { triples, amounts: pairs.concat(amounts) };
  }

  // --------------------------------------------------------------- topics
  // What a sentence is about. A rule reads the sentences about its own topic
  // (and, when the question asks only that rule, the sentences about none).
  const TOPIC = {
    acknowledge: /\backnowledg/i,
    // A decision: "accept or reject", "deny", "decide". A bare "accepts" is
    // what starts the pay clock ("pay within 5 business days after it accepts
    // the claim"), so it does not count.
    decide: /\b(?:accept(?:s|ed|ing)?\s+or\s+(?:reject|den)\w*|acceptance\s+or\s+(?:rejection|denial)|reject\w*|den(?:y|ies|ied|ial|ying)|decid\w*|decision\w*|determin\w*)\b/i,
    pay: /\b(?:pay|pays|paid|paying|payments?|tender\w*)\b/i,
    limits: /\b(?:liabilit\w*|bodily|property damage|per person|per accident|per incident)\b|\$\s?\d{1,3},\d{3}|\b\d{2,3}\s*\/\s*\d{2,3}\s*\/\s*\d{2,3}\b/i,
    um: /\b(?:uninsured|underinsured|um\/uim|um)\b/i,
    ce: /\b(?:continuing education|ce|hours?|credits?)\b/i,
  };
  const OWN = { acknowledge: ['acknowledge'], decide: ['decide'], pay: ['pay'], payDeny: ['pay', 'decide'], limits: ['limits'], um: ['um'], ce: ['ce'] };
  const COMPAT = { acknowledge: [], decide: [], pay: ['decide'], payDeny: [], limits: [], um: ['limits'], ce: [] };
  const topicsOf = (s) => Object.keys(TOPIC).filter((k) => TOPIC[k].test(s));

  // Words that name a real exception, an extension or another case.
  const COND_WORDS = ['surplus', 'arson', 'catastroph\\w*', 'disasters?', 'emergenc\\w*', 'extend\\w*', 'extensions?', 'additional', 'more time',
    'needs? more', 'interest', 'penalt\\w*', 'delay\\w*', 'thereafter', 'except\\w*', 'caps?', 'capped', 'limited', 'ethics?', 'prorat\\w*',
    'designations?', 'workers', 'dui', 'convict\\w*', 'sr-22', 'death', 'dies', 'killed', 'fatal\\w*', 'tow', 'towing', 'commercial',
    'investigat\\w*', 'classroom', 'exempt\\w*', 'waive\\w*', 'carry\\s?forward', 'carryover', '(?:20|twenty)\\s+(?:or more\\s+)?years',
    'long[- ]licensed', 'bills?', 'propos\\w*', 'pending'];
  // Words that mark an older text of the law.
  const HIST_WORDS = ['versions?', 'previous(?:ly)?', 'earlier', 'older', 'former(?:ly)?', 'prior', 'supersed\\w*', 'amend\\w*', 'chang\\w*',
    'repeal\\w*', 'used to', 'originally', 'no longer', 'in the past', 'once (?:required|had|gave|allowed|set|said|was)'];
  // Words that report what a source says.
  const SRC_WORDS = ['sources?', 'summar\\w*', 'guides?', 'explainers?', 'snippets?', 'quot\\w*'];
  // Fine print too, but never enough to let off a second figure in the right
  // figure's list or clause.
  const SOFT_WORDS = ['cites?', 'cited', 'describ\\w*', 'according to', 'could not', 'couldn\'t', 'did not', 'didn\'t', 'not sure',
    'uncertain', 'unconfirmed', 'unverified', 'cannot', 'can\'t', 'unable', 'higher', 'lower', 'raise\\w*', 'unlike', 'whereas'];
  const wordsRe = (list) => new RegExp('\\b(?:' + list.join('|') + ')\\b', 'i');
  const COND = wordsRe(COND_WORDS);
  // The new figure of a change: the change's own verb ("has been extended to") is not an extension.
  const COND_CHANGE = wordsRe(COND_WORDS.filter((w) => !/^ext/.test(w)));
  const condFor = (m) => (m.changed ? COND_CHANGE : COND);
  const HIST = wordsRe(HIST_WORDS);
  const SRC = wordsRe(SRC_WORDS);
  const FINE = wordsRe(COND_WORDS.concat(HIST_WORDS, SRC_WORDS, SOFT_WORDS));
  const DATED = /\b(?:19|20)\d\d\b/;
  const DATED_REF = /\b(?:before|until|prior to|since)\s+(?:19|20)\d\d\b/i;
  const realException = (c) => COND.test(c) || SRC.test(c) || (HIST.test(c) && DATED.test(c)) || DATED_REF.test(c);

  // ------------------------------------------------------ lists and clauses
  // Figures in one list ("15, 30 or 45 days", "5 days, 15 days or 45 days",
  // "25/50/25 or 30/60/25") form one group. A group's clause runs from the
  // clause mark before its first figure to the one after its last, so the
  // commas inside the list do not split it.
  // "then" after before, since or until is a time ("before then"), not a joint.
  const CLAUSE_SPLIT = /[,;()]|\s-\s|\b(?:(?<!\b(?:before|since|until|till|back|by|from)\s+)then|and|but|while|whereas)\b/gi;
  const SEP_ONLY = /^[\s,"']*(?:(?:or|and|to|through|thru|nor|and\/or)\b[\s,"']*)?$|^\s*[-/]\s*$/i;
  const FROM_BEFORE = /\bfrom\s+(?:the\s+|a\s+)?$/i;
  const CHANGE = /\b(?:chang\w*|cut|cuts|shorten\w*|reduc\w*|lower\w*|rais\w*|increas\w*|amend\w*|revis\w*|moved|went|dropped)\b/i;
  // Now and then (see the header). A year may come with its month and day.
  const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  const YEAR = '(?:' + MONTH + '\\s+(?:\\d{1,2},?\\s+)?|\\d{1,2}\\s+' + MONTH + ',?\\s+)?(?:19|20)\\d\\d\\b';
  // A change or an update counts only as "the change" or "the 2023 change" ("after changes to the policy" is not one).
  const CHANGE_NOUN = '(?:(?:(?:the|its|that|this|an?)\\s+)?(?:(?:19|20)\\d\\d\\s+)?(?:amendments?|revisions?|reforms?|new\\s+(?:law|rule|statute|text|version)|(?:law|rule)\\s+changes?|legislation)'
    + '|(?:(?:the|its|that|this)\\s+(?:(?:19|20)\\d\\d\\s+)?|(?:19|20)\\d\\d\\s+)(?:changes?|updates?))\\b';
  const RULE_NOUN = '(?:rule|version|text|law|statute|deadline|period|standard|requirement|limit|minimum|regulation|provision|wording|figure)s?\\b';
  const CURRENT = new RegExp('\\b(?:now|currently|current|today|presently|at present|in effect|in force|nowadays|these days)\\b'
    + '|\\b(?:since|after|following|as of|effective|starting|beginning)\\s+' + CHANGE_NOUN
    + '|\\b(?:since|as of|effective|starting|beginning)\\s+(?:(?:on|in|from)\\s+)?' + YEAR
    + '|\\bpost-?(?:19|20)\\d\\d\\b|\\bsince (?:then|that time)\\b|\\bunder the (?:new|amended|revised|updated|current)\\b'
    + '|\\b(?:the|a|its) (?:new|amended|revised|updated) ' + RULE_NOUN, 'i');
  // "used to" that means "was used for" ("the form used to file") is not the old rule.
  const USED_TO = '(?<!\\b(?:is|are|was|were|be|been|being|gets?|got)\\s+)\\bused to\\s+(?:be|require|have|allow|give|set|say|apply|mean|run|take|stand|read|make|treat|permit|mandate|need|provide|grant)\\b';
  const OLD_CLAUSE = new RegExp(USED_TO
    + '|\\b(?:previously|formerly|originally|historically)\\b(?!\\s+(?:requested|filed|submitted|received|reported|paid|issued|denied|accepted|provided|sent|noted|mentioned|stated|described|discussed|explained|asked|agreed|approved|scheduled|estimated|notified))'
    + '|\\bin the past\\b(?!\\s+(?:\\d|few|several|two|three|year|month|week|day))|\\b(?:at one time|back then|no longer)\\b'
    + '|\\bonce (?:required|had|gave|allowed|set|said|was|were)\\b'
    + '|(?<!\\b(?:received|filed|made|submitted|reported|opened|incurred|issued|written|arising|occurring|purchased|bought|sold)\\s+)\\b(?:until|before|prior to)\\s+(?:' + YEAR + '|' + CHANGE_NOUN + ')'
    + '|\\bpre-?(?:19|20)\\d\\d\\b|\\bbefore (?:that|then)\\b'
    + '|\\b(?:old|former|earlier|previous|prior|original|outdated|older|superseded|repealed)\\s+(?:(?:19|20)\\d\\d\\s+)?(?:[\\w$/,.-]+\\s+)?' + RULE_NOUN, 'i');
  // The words right before a figure: it is the new one, or the old one. A
  // change: "changed to", "cut it to", "amended in 2023 to", "replaced by",
  // "became", and "extended", "lengthened" or "increased" only with "has
  // been", "was" or an object ("the amendment extended it to 30 days"), since
  // "can be extended to 45 days" and ", extended to 40 days if ..." are
  // extensions.
  const NEW_BEFORE = /\b(?:now|currently)\s+(?:[a-z]+\s+){0,2}$/i;
  const OBJ = '(?:it|this|that|them|the\\s+[a-z]+|its\\s+[a-z]+)\\s+';
  const GAP = '(?:[\\w,]+\\s+){0,3}?';
  const CHANGE_VERBS = 'changed|amended|revised|shortened|lengthened|extended|increased|decreased|reduced|raised|lowered|cut|moved';
  const CHANGED_TO = new RegExp('(?:\\b(?:changed|amended|revised|shortened|decreased|reduced|raised|lowered|cut|moved|dropped|rose|fell|went)\\s+(?:' + OBJ + ')?' + GAP + '(?:back\\s+)?to\\s+'
    + '|(?:\\b(?:has|have|had)\\s+been\\s+|\\b(?:was|were)\\s+)(?:extended|lengthened|increased)\\s+' + GAP + 'to\\s+|\\b(?:extended|lengthened|increased)\\s+' + OBJ + GAP + 'to\\s+'
    + '|\\b(?:replaced|superseded)\\s+(?:by|with)\\s+|\\bbec(?:ame|omes|ome)\\s+)(?:(?:an?|the)\\s+)?(?:new\\s+)?$', 'i');
  const OLD_LEAD = new RegExp('(?:' + USED_TO + '\\s+(?:[a-z]+\\s+){0,2}|\\b(?:previously|formerly|originally)\\s+(?:(?:was|were|had|required|allowed|gave|set|said|been)\\s+)?|\\bonce\\s+(?:required|had|gave|allowed|set|said|was|were)\\s+'
    + '|\\b(?:' + CHANGE_VERBS + '|went|up|down)\\s+' + GAP + 'from\\s+|\\breplac(?:ing|es|ed)\\s+'
    + '|\\b(?:instead of|rather than|in place of)\\s+(?:(?:an?|the|its)\\s+)?(?=(?:old|former|earlier|previous|prior|original)\\s))(?:(?:an?|the|its)\\s+)?(?:(?:old|former|earlier|previous|prior|original)\\s+)?$', 'i');
  // A bare "instead of 15 days" is the old figure only in a sentence about a
  // change or the rule now ("now 30 days instead of 15"); otherwise it may be
  // the standard rule next to an exception ("the 30th business day for a
  // surplus lines insurer, instead of 15 days").
  const INSTEAD = /\b(?:instead of|rather than|in place of)\s+(?:(?:an?|the|its)\s+)?$/i;
  // "the former 15-day rule", "the old 25/50/25 limits": only with the rule's noun after the figure.
  const OLD_ADJ = /\b(?:old|former|earlier|previous|prior|original|outdated|older|superseded|repealed)\s+(?:(?:19|20)\d\d\s+)?$/i;
  const NOUN_AFTER = new RegExp('^[\\s-]*' + RULE_NOUN, 'i');
  // The words right after a figure: "the 15-day deadline was repealed", "the
  // 15-day rule was amended in 2023 to 30 days", "15 days, which was changed
  // to 30 days", "the 15-day deadline is outdated", "the 15-day rule no longer
  // applies". A change counts only when the new figure comes right after it.
  const AUX = '(?:was|were|has been|have been|had been)\\s+(?:(?:later|since|then|also|subsequently|eventually)\\s+)?';
  const OLD_AFTER = new RegExp('^[\\s,-]*(?:(?:[a-z\'-]+\\s+){0,2}?' + RULE_NOUN + '\\s+)?(?:(?:in|of|under)\\s+(?:section|§|the\\s+(?:statute|code|law|rule|regulation))[^,;]{0,30}?\\s+)?(?:(?:which|that)\\s+)?'
    + '(?:' + AUX + '(?:repealed|superseded|replaced|abolished|eliminated|struck|rescinded)\\b'
    + '|' + AUX + '(?:' + CHANGE_VERBS + ')\\s+' + GAP + 'to\\s+(?:(?:an?|the)\\s+)?(?:new\\s+)?$'
    + '|(?:became|becomes|has become|have become)\\s+(?:(?:an?|the)\\s+)?(?:new\\s+)?$'
    + '|(?:changed|went|rose|fell|dropped|moved|jumped|grew|shrank)\\s+(?:up\\s+|down\\s+)?' + GAP + 'to\\s+(?:(?:an?|the)\\s+)?(?:new\\s+)?$'
    + '|(?:is|are|was|were)\\s+(?:now\\s+)?(?:outdated|obsolete|out of date|superseded|repealed|rescinded|abolished)\\b|no longer\\b)', 'i');
  const PAST = /\b(?:used to|was|were|had been|formerly|previously|originally|no longer|in the past|once (?:required|had|gave|allowed|set|said)|repealed|superseded|replaced|(?:until|before|prior to)\s+(?:19|20)\d\d)\b|\b(?:earlier|older|previous|former|prior|old)\s+(?:rule|version|text|law|statute|deadline|period|standard|requirement|limits?|minimums?)\b/i;
  // 'current', 'old', 'both' or null for a stretch of text.
  function tenseOf(text) {
    const now = CURRENT.test(text);
    const then = OLD_CLAUSE.test(text);
    return now && then ? 'both' : now ? 'current' : then ? 'old' : null;
  }
  // The sentence's opening phrase: its words before the first clause mark,
  // when they come before every figure.
  function openingOf(s, firstAt) {
    const m = new RegExp(CLAUSE_SPLIT.source, 'i').exec(s);
    return m && m.index <= firstAt ? s.slice(0, m.index) : '';
  }
  // A stretch's own tense, else the opening phrase's when the stretch comes
  // after it; 'both' is read as neither.
  function tenseIn(own, opening, from) {
    const t = tenseOf(own) || (opening && from >= opening.length ? tenseOf(opening) : null);
    return t === 'both' ? null : t;
  }
  // The tense at a place in a sentence with no figure of its own (a period,
  // a yes or no): its clause, else the opening phrase.
  function tenseAt(s, at, end) {
    const [cs, ce] = clauseSpan(s, at, end);
    return tenseIn(s.slice(cs, ce), openingOf(s, cs), cs);
  }
  function clauseSpan(s, start, end) {
    let cs = 0;
    let ce = s.length;
    const re = new RegExp(CLAUSE_SPLIT.source, 'gi');
    let m;
    while ((m = re.exec(s))) {
      if (m.index + m[0].length <= start) cs = m.index + m[0].length;
      else if (m.index >= end) { ce = m.index; break; }
    }
    return [cs, ce];
  }
  // Groups, clauses, and now or then, for the figures of one sentence.
  function annotate(s, list) {
    list.sort((a, b) => a.at - b.at || a.end - b.end);
    const parent = Object.create(null);
    const find = (g) => { while (parent[g] !== undefined) g = parent[g]; return g; };
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (b.at < a.end) continue;
      const between = s.slice(a.end, b.at);
      if (!SEP_ONLY.test(between)) continue;
      const ga = find(a.group);
      const gb = find(b.group);
      if (ga !== gb) parent[gb] = ga;
      // "cut the deadline from 90 days to 60 days": 90 is the old figure.
      if (/^\s*to\s*$/i.test(between) && FROM_BEFORE.test(s.slice(Math.max(0, a.at - 12), a.at)) && CHANGE.test(s)) { a.old = true; b.isNew = true; }
    }
    const spans = Object.create(null);
    for (const m of list) {
      m.group = find(m.group);
      const sp = spans[m.group];
      if (!sp) spans[m.group] = { start: m.at, end: m.end };
      else { sp.start = Math.min(sp.start, m.at); sp.end = Math.max(sp.end, m.end); }
    }
    for (const g of Object.keys(spans)) {
      const sp = spans[g];
      [sp.cs, sp.ce] = clauseSpan(s, sp.start, sp.end);
      sp.clause = s.slice(sp.cs, sp.ce);
      sp.kinds = topicsOf(sp.clause);
    }
    // Now and then, for each group: the words right around it, then its own
    // part of its clause, then the sentence's opening phrase.
    const opening = list.length ? openingOf(s, list[0].at) : '';
    for (const g of Object.keys(spans)) {
      const sp = spans[g];
      let prevEnd = sp.cs;
      let nextAt = sp.ce;
      let nextAny = s.length;
      for (const x of list) {
        if (String(x.group) === g) continue;
        if (x.end <= sp.start && x.end > prevEnd) prevEnd = x.end;
        if (x.at >= sp.end) { nextAt = Math.min(nextAt, x.at); nextAny = Math.min(nextAny, x.at); }
      }
      const before = s.slice(prevEnd, sp.start);
      const after = s.slice(sp.end, nextAny);
      const old = OLD_LEAD.test(before) || (OLD_ADJ.test(before) && NOUN_AFTER.test(after)) || OLD_AFTER.test(after)
        || (INSTEAD.test(before) && (CURRENT.test(s) || CHANGE.test(s)));
      sp.changed = CHANGED_TO.test(before);
      const isNew = sp.changed || NEW_BEFORE.test(before);
      sp.tense = old && !isNew ? 'old' : isNew && !old ? 'current' : old ? null : tenseIn(s.slice(prevEnd, nextAt), opening, sp.cs);
      // With no word for now or then, the year of the version its words name
      // ("the 2003 version said 15 days"), for analyze() to compare.
      sp.year = sp.tense || old || isNew ? null
        : versionYear(s.slice(prevEnd, nextAt)) || (opening && sp.cs >= opening.length ? versionYear(opening) : null);
    }
    for (const m of list) {
      const sp = spans[m.group];
      m.cs = sp.cs;
      m.ce = sp.ce;
      m.gs = sp.start;
      m.clause = sp.clause;
      m.clauseKinds = sp.kinds;
      // The two figures of a change ("from 90 days to 60 days") share a group.
      const tense = m.old ? 'old' : m.isNew ? 'current' : sp.tense;
      m.changed = !!m.isNew || (tense === 'current' && sp.changed);
      m.year = tense ? null : sp.year;
      m.old = tense === 'old';
      m.current = tense === 'current';
      m.past = m.old || PAST.test(sp.clause);
    }
    return list;
  }
  // The year of a version of the law a stretch names: a year next to a word
  // for the law's text ("the 2003 version", "2023 Florida Statutes"), or null.
  const VERSION_WORD = /\b(?:versions?|texts?|statutes?|code|laws?|editions?|amendments?|regulations?|rules?)\b/i;
  function versionYear(text) {
    if (!VERSION_WORD.test(text)) return null;
    const years = (text.match(/\b(?:19|20)\d\d\b/g) || []).map(Number);
    return years.length ? Math.max(...years) : null;
  }
  // Versions told apart only by their year ("the 2003 version said 15 days;
  // the 2023 version says 30 days"): among the figures of one kind about one
  // topic (or, when the question asks one rule, about none), the latest
  // version is the rule now and the earlier ones are old.
  function settleVersions(segs, single) {
    const kinds = [(seg) => seg.days, (seg) => seg.hours, (seg) => money(seg).triples.concat(money(seg).amounts)];
    for (const get of kinds) {
      const byTopic = new Map();
      for (const seg of segs) {
        for (const m of get(seg)) {
          if (!m.year) continue;
          const key = (m.clauseKinds.length ? m.clauseKinds : seg.kinds).join(',');
          if (!key && !single) continue;
          if (!byTopic.has(key)) byTopic.set(key, []);
          byTopic.get(key).push(m);
        }
      }
      for (const list of byTopic.values()) {
        const last = Math.max(...list.map((m) => m.year));
        if (list.every((m) => m.year === last)) continue;
        for (const m of list) {
          if (m.year < last) { m.old = true; m.past = true; } else m.current = true;
        }
      }
    }
  }

  // ---------------------------------------------------------------- units
  // A unit written apart from the number: "15 days, counted as business days",
  // "40 days (business days only)", "15 days. These are calendar days."
  const UNIT_BUS = /\b(?:counted|measured|calculated|computed)\s+(?:as|in)\s+(?:business|working)\s+days\b|\(\s*(?:in\s+)?(?:business|working)\s+days(?:\s+only)?\s*\)|\b(?:business|working)\s+days\s+only\b|\b(?:business|working)\s+days,?\s+not\s+calendar\s+days\b|\b(?:these|those|they)\s+are\s+(?:business|working)\s+days\b|\b(?:exclud(?:es|ing)|not\s+including)\s+(?:weekends|saturdays|sundays|(?:legal\s+|public\s+|state\s+)?holidays)\b|\bnot\s+count(?:ing)?\s+(?:weekends|holidays)\b|\bweekends\s+(?:and\s+holidays\s+)?(?:are\s+)?(?:excluded|not\s+counted|not\s+included)\b/i;
  // "including weekends" is calendar days; "not including weekends" is not.
  const UNIT_CAL = /\b(?:counted|measured|calculated|computed)\s+(?:as|in)\s+calendar\s+days\b|\(\s*(?:in\s+)?calendar\s+days(?:\s+only)?\s*\)|\bcalendar\s+days\s+only\b|\bcalendar\s+days,?\s+not\s+(?:business|working)\s+days\b|\b(?:these|those|they)\s+are\s+calendar\s+days\b|(?<!\bnot\s+)\bincluding\s+weekends\b/i;
  const UNIT_NEXT = /^(?:these|those|they|the days|the deadline|the period|this|that|it)\b/i;
  function unitIn(text) {
    const b = text.match(UNIT_BUS);
    const c = text.match(UNIT_CAL);
    if (b && !c) return { qual: 'business', text: b[0] };
    if (c && !b) return { qual: 'calendar', text: c[0] };
    return null;
  }
  function readUnits(segs) {
    segs.forEach((seg, i) => {
      const groups = [];
      for (const m of seg.days) if (!groups.includes(m.group)) groups.push(m.group);
      for (const g of groups) {
        const members = seg.days.filter((m) => m.group === g);
        if (members.some((m) => m.weeks) || !members.some((m) => !m.qual)) continue;
        const end = Math.max(...members.map((m) => m.end));
        const later = seg.days.filter((m) => m.group !== g && m.at >= end).map((m) => m.at);
        let u = unitIn(seg.text.slice(end, Math.min(seg.text.length, end + 80, ...later)));
        if (!u && !later.length) {
          const next = segs[i + 1];
          if (next && next.line === seg.line && !next.days.length && UNIT_NEXT.test(next.text)) u = unitIn(next.text);
        }
        if (!u) continue;
        const phrase = u.text.trim().replace(/^\(\s*|\s*\)$/g, '');
        for (const m of members) if (!m.qual) { m.qual = u.qual; m.text += ' (' + phrase.charAt(0).toLowerCase() + phrase.slice(1) + ')'; }
      }
    });
  }

  // ----------------------------------------------------------- sentences
  // A sentence that names no topic continues the one before it in the same
  // bullet or paragraph ("... must accept or reject the claim. It must do so
  // within 15 business days ...").
  function analyze(text, single) {
    const segs = [];
    for (const { text: s, line } of sentences(text)) {
      const ownKinds = topicsOf(s);
      let kinds = ownKinds;
      const prev = segs[segs.length - 1];
      if (!kinds.length && prev && prev.line === line) kinds = prev.kinds.slice();
      const gid = counter();
      segs.push({ text: s, line, ownKinds, kinds, days: annotate(s, dayMentions(s, gid)), hours: annotate(s, mentions(HOUR_RE, s, false, gid)), money: null });
    }
    readUnits(segs);
    settleVersions(segs, single);
    return segs;
  }
  function money(seg) {
    if (!seg.money) seg.money = moneyMentions(seg.text);
    return seg.money;
  }

  // Another state named in a sentence: its figures are not this state's.
  // Named by its name, or, for the states the key has rules for, by the
  // short forms citations use ("Tex. Ins. Code", "Fla. Stat.", "N.Y.",
  // "10 CCR", "215 ILCS", "O.C.G.A.") and its postal code in capitals ("TX").
  const STATES = Object.create(null);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const SHORT = {
    texas: { code: 'TX', forms: ['tex\\.'] },
    florida: { code: 'FL', forms: ['fla\\.'] },
    california: { code: 'CA', forms: ['cal\\.', 'calif\\.', 'c\\.c\\.r\\.', 'ccr'] },
    new_york: { code: 'NY', forms: ['n\\.\\s?y\\.', 'nycrr'] },
    ohio: { code: 'OH', forms: ['o\\.r\\.c\\.', 'orc'] },
    illinois: { code: 'IL', forms: ['ill\\.', 'ilcs'] },
    pennsylvania: { code: 'PA', forms: ['pa\\.'] },
    arizona: { code: 'AZ', forms: ['ariz\\.', 'a\\.r\\.s\\.'] },
    georgia: { code: 'GA', forms: ['ga\\.', 'o\\.c\\.g\\.a\\.', 'ocga'] },
  };
  // A short form ends in a period or stands alone as a word.
  const shortSrc = (f) => '(?<![\\w.])' + f + (/\.$/.test(f) ? '' : '(?![\\w])');
  function statesFor(contextId) {
    if (!STATES[contextId]) {
      const own = KEY.STATES.find((s) => s.id === contextId);
      const others = KEY.STATES.filter((s) => s.id !== contextId).map((s) => ({ label: s.label, src: (s.id === 'virginia' ? '(?<!west\\s)' : '') + esc(s.label) }));
      if (own && own.id === 'washington') others.push({ label: 'Washington, D.C.', src: 'washington,?\\s*d\\.?\\s*c' });
      const short = KEY.STATES.filter((s) => SHORT[s.id]).map((s) => ({ id: s.id, label: s.label, forms: SHORT[s.id].forms.map(shortSrc).join('|'), code: '(?<![\\w.])' + SHORT[s.id].code + '(?![\\w])' }));
      const otherShort = short.filter((s) => s.id !== contextId);
      const ownShort = short.find((s) => s.id === contextId);
      STATES[contextId] = {
        any: new RegExp('\\b(?:' + others.map((o) => o.src).join('|') + ')\\b', 'i'),
        each: others.map((o) => ({ label: o.label, re: new RegExp('^(?:' + o.src + ')$', 'i') })),
        shortForms: otherShort.map((s) => ({ label: s.label, re: new RegExp(s.forms, 'i') })),
        shortCodes: otherShort.map((s) => ({ label: s.label, re: new RegExp(s.code) })),
        own: own ? new RegExp('\\b' + esc(own.label) + '\\b', 'i') : null,
        ownShort: ownShort ? [new RegExp(ownShort.forms, 'i'), new RegExp(ownShort.code)] : [],
      };
    }
    return STATES[contextId];
  }
  // The first other state a text names, by name or short form, or null.
  function otherStateIn(text, contextId) {
    const st = statesFor(contextId);
    let best = null;
    const m = st.any.exec(text);
    if (m) {
      const hit = st.each.find((o) => o.re.test(m[0]));
      best = { at: m.index, label: hit ? hit.label : m[0] };
    }
    for (const o of st.shortForms.concat(st.shortCodes)) {
      const x = o.re.exec(text);
      if (x && (!best || x.index < best.at)) best = { at: x.index, label: o.label };
    }
    return best;
  }
  function ownStateIn(text, contextId) {
    const st = statesFor(contextId);
    return !!((st.own && st.own.test(text)) || st.ownShort.some((re) => re.test(text)));
  }

  // How a sentence relates to a rule: 'topic' (about it), 'neutral' (about no
  // rule), 'other' (only about another rule), 'otherState' (with the state's
  // name, and whether this state is named too). `mixed` marks a sentence
  // about this rule and another one too.
  function relation(seg, rule) {
    const hit = otherStateIn(seg.text, rule.contextId);
    if (hit) return { rel: 'otherState', state: hit.label, ownToo: ownStateIn(seg.text, rule.contextId) };
    return relKinds(seg.kinds, rule);
  }
  function relKinds(kinds, rule) {
    const own = OWN[rule.kind];
    const ok = own.concat(COMPAT[rule.kind]);
    if (kinds.some((k) => own.includes(k))) return { rel: 'topic', mixed: kinds.some((k) => !ok.includes(k)), kinds };
    return { rel: kinds.some((k) => !ok.includes(k)) ? 'other' : 'neutral', kinds };
  }
  // A figure's own clause decides when it names a topic; otherwise its sentence.
  function mentionRel(m, seg, rule) {
    const c = relKinds(m.clauseKinds, rule);
    return c.rel === 'neutral' ? relKinds(seg.kinds, rule) : c;
  }
  // Is the sentence read for this rule at all (another state's included)?
  function readFor(seg, rule, ctx) {
    const where = relation(seg, rule);
    const rel = where.rel === 'otherState' ? relKinds(seg.kinds, rule).rel : where.rel;
    return { where, abroad: where.rel === 'otherState', read: !(rel === 'other' || (rel === 'neutral' && !ctx.single)) };
  }

  // A figure's own stretch of text, where its fine print must be named: its
  // clause's opening words before its list's first figure ("Some sources
  // describe it as 15 days, 15 working days or 15 calendar days"), and the
  // text from the figure before it in the sentence (or the sentence's start,
  // so an opening condition counts) up to the next figure of its list, or up
  // to the clause of the next figure after it, or the sentence's end. A caveat
  // about another figure ("..., although some sources cite 15 days") is that
  // figure's, not this one's.
  function ownSpan(s, m, all) {
    let start = 0;
    let next = null;
    for (const x of all) {
      if (x === m || (x.at === m.at && x.end === m.end)) continue;
      if (x.end <= m.at && x.end > start) start = x.end;
      if (x.at >= m.end && (!next || x.at < next.at)) next = x;
    }
    const end = !next ? s.length : next.cs >= m.ce ? next.cs : next.at;
    return [start, Math.max(start, end)];
  }
  const ownText = (s, m, all) => s.slice(m.cs, Math.max(m.cs, m.gs)) + ' ' + s.slice(...ownSpan(s, m, all));
  // A right figure counts only when it is stated as the rule, not inside an
  // exception, an extension or what a source says ("although some sources
  // cite 15 days", "extended to 40 calendar days if it needs more time",
  // "surplus lines insurers have 15 days"): its own stretch within its clause
  // must name none. "Not an eligible surplus lines insurer" names the rule's
  // own case, not the exception.
  const NOT_EXCEPTION = /\b(?:not|non|other than|excluding)[\s-]+(?:(?:an?|the|any|eligible)\s+)*(?:surplus(?:\s+lines?)?|[\w-]+)/gi;
  function caveated(s, m, all) {
    const [start, end] = ownSpan(s, m, all);
    const own = s.slice(Math.max(start, m.cs), Math.min(end, m.ce)).replace(NOT_EXCEPTION, ' ');
    // Given as the rule now ("since the 2019 amendment, 15 days"): only a real
    // exception or a source's words, as for any figure given as the rule now.
    return m.current ? condFor(m).test(own) || SRC.test(own) : realException(own);
  }
  // The key's own fine-print figures: the condition must be named in the
  // figure's own stretch (above) or the sentence's opening label or
  // condition, or, except for an older text (`near`), in a sentence of the
  // same bullet or paragraph that gives no figure of its own ("Texas applies
  // a different deadline to an eligible surplus lines insurer. That insurer
  // must acknowledge ... the 30th business day"). A sentence with a figure
  // speaks for that figure.
  const MARKERS = new Map();
  for (const r of RULES) for (const fp of r.finePrint || []) MARKERS.set(fp, (fp.markers || []).map((src) => new RegExp(src, 'i')));
  function knownFinePrint(rule, test, own, line) {
    return (rule.finePrint || []).some((fp) => test(fp) && MARKERS.get(fp).some((re) => re.test(own) || (!fp.near && re.test(line))));
  }
  function quietLine(seg, ctx) {
    return ctx.segs.filter((x) => x !== seg && x.line === seg.line && !x.days.length && !x.hours.length
      && !money(x).triples.length && !money(x).amounts.length).map((x) => x.text).join(' ');
  }
  // A second figure in the same list or clause as a right one.
  const withHit = (m, hits) => hits.some((h) => h.group === m.group || (h.cs < m.ce && m.cs < h.ce));
  // A sentence's opening label or condition scopes over its figures
  // ("Arson exception: Where the insurer suspects arson, the 15 business days
  // is read as 30 business days").
  const FRAME = /^\s*(?:[^:]{1,40}:\s*)?(?:if|where|when|whenever|unless|once|upon|for|in case|in the case of|after|following|during)\b/i;
  function frameOf(seg, m) {
    const label = (seg.text.match(/^\s*([^:]{1,40}):/) || [])[1] || '';
    return (FRAME.test(seg.text) ? seg.text.slice(0, m.cs) : '') + ' ' + label;
  }
  // Is a figure that is not the rule's own fine print? Judged on its own
  // stretch of text and the sentence's opening label or condition, never on
  // words that belong to another figure.
  function isFine(m, seg, hits, known, all, ctx) {
    const own = ownText(seg.text, m, all) + ' ' + frameOf(seg, m);
    if (m.current) return condFor(m).test(own) || SRC.test(own); // given as the rule today
    if (withHit(m, hits)) return realException(own);
    return known(own, quietLine(seg, ctx)) || FINE.test(own);
  }
  const sameState = (rule) => RULES.filter((r) => r.contextId === rule.contextId && r.id !== rule.id);
  const firstOf = (list, now) => (now ? list.filter((x) => !x.past) : list)[0] || null;
  // Next to a right figure given as the rule now, another figure in a clause
  // about the past ("It was 30 days, but it was changed to 15 days") is history.
  function settle(rightOnes, conflicts, finePrint) {
    if (!rightOnes.some((x) => x.m.current && !x.caveat)) return;
    for (let i = conflicts.length - 1; i >= 0; i--) if (conflicts[i].past && !conflicts[i].current) finePrint.push(conflicts.splice(i, 1)[0]);
  }

  // ----------------------------------------------------------- deadlines
  function fitDays(m, main, qUnit) {
    if (m.weeks) {
      if (main.unit === 'business') return m.weeks * 5 + m.extraDays === main.n ? 'open' : 'number';
      return m.n === main.n ? 'match' : 'number';
    }
    if (m.n !== main.n) return 'number';
    const qual = m.qual || (main.unit === 'business' && qUnit === 'business' ? 'business' : null);
    if (main.unit === 'business') return qual === 'business' ? 'match' : qual === 'calendar' ? 'unit' : 'open';
    return qual === 'business' ? 'unit' : 'match';
  }
  function questionUnit(q) {
    return /\b(?:business|working)\s+days?\b/i.test(q) ? 'business' : /\bcalendar\s+days?\b/i.test(q) ? 'calendar' : null;
  }
  function gradeDays(rule, ctx) {
    const qUnit = questionUnit(ctx.question);
    const main = rule.main;
    const siblings = sameState(rule).filter((r) => r.main.type === 'days');
    const fits = (m, r) => ['match', 'open'].includes(fitDays(m, r.main, qUnit));
    const matches = [];
    const opens = [];
    const conflicts = [];
    const finePrint = [];
    const earlier = [];
    const foreign = { equal: null, differ: null };
    let now = false;
    for (const seg of ctx.segs) {
      const { where, abroad } = readFor(seg, rule, ctx);
      const items = [];
      for (const m of seg.days) {
        const { rel, mixed, kinds } = mentionRel(m, seg, rule);
        if (rel === 'other' || (rel === 'neutral' && !ctx.single)) continue;
        if (m.additional) continue;
        items.push({ m, mixed, kinds, fit: m.old ? 'old' : fitDays(m, main, qUnit) });
      }
      if (abroad) {
        for (const { m, fit } of items) {
          const note = { found: m.text, state: where.state, ownToo: where.ownToo };
          if (fit === 'match' || fit === 'open') foreign.equal = foreign.equal || note;
          else if (fit !== 'old') foreign.differ = foreign.differ || note;
        }
        continue;
      }
      const hits = items.filter((x) => x.fit === 'match' || x.fit === 'open').map((x) => x.m);
      for (const { m, mixed, kinds, fit } of items) {
        // Called the old rule: the right figure does not count, another one is fine print.
        if (fit === 'old') { (fits(m, rule) ? earlier : finePrint).push(m); continue; }
        if (fit === 'match' || fit === 'open') {
          (fit === 'match' ? matches : opens).push({ m, caveat: caveated(seg.text, m, seg.days) });
          continue;
        }
        // Another rule's own figure: in a clause about that rule, or in a
        // sentence about no rule when the question asks that rule too.
        if (siblings.some((r) => fits(m, r) && (OWN[r.kind].some((k) => kinds.includes(k))
          || (!seg.ownKinds.length && !m.clauseKinds.length && ctx.ids.includes(r.id))))) continue;
        const known = (own, line) => knownFinePrint(rule, (fp) => fp.n === m.n && (!fp.unit || !m.qual || fp.unit === m.qual), own, line);
        if (isFine(m, seg, hits, known, seg.days, ctx)) { finePrint.push(m); continue; }
        if (mixed && !m.current && !withHit(m, hits)) continue;
        conflicts.push(m);
        if (m.current) now = true;
      }
    }
    settle(matches.concat(opens), conflicts, finePrint);
    // Next to a figure given as the rule, a right figure inside an exception
    // or a source's words does not count.
    const counted = (list) => list.filter((x) => !(conflicts.length && x.caveat)).map((x) => x.m);
    return { stated: firstOf(counted(matches), now), open: counted(opens)[0] || null, conflicts, finePrint, foreign, earlier: earlier[0] || null };
  }
  function daysAnywhere(rule, ctx) {
    const qUnit = questionUnit(ctx.question);
    for (const seg of ctx.segs) {
      if (relation(seg, rule).rel === 'otherState') continue;
      const m = seg.days.find((x) => !x.additional && !x.old && ['match', 'open'].includes(fitDays(x, rule.main, qUnit)));
      if (m) return m.text;
    }
    return null;
  }

  // --------------------------------------------------------------- limits
  function gradeLimits(rule, ctx) {
    const main = rule.main;
    const set = [main.person, main.accident, main.property];
    const isMain = (v) => v[0] === main.person && v[1] === main.accident && v[2] === main.property;
    const tri = [];
    const roles = { person: [], accident: [], property: [] };
    const conflicts = [];
    const finePrint = [];
    const earlier = [];
    const seen = new Set();
    const foreign = { equal: null, differ: null };
    let now = false;
    for (const seg of ctx.segs) {
      const { where, abroad, read } = readFor(seg, rule, ctx);
      if (!read) continue;
      const mm = money(seg);
      if (abroad) {
        const sums = mm.amounts.filter((a) => a.value >= 1000);
        if (!mm.triples.length && !sums.length) continue;
        const note = { found: mm.triples.length ? mm.triples[0].text : sums.map((a) => a.text).join(' / '), state: where.state, ownToo: where.ownToo };
        const all = ['person', 'accident', 'property'].every((k) => sums.some((a) => a.role === k && a.value === main[k]));
        if (mm.triples.some((t) => isMain(t.values)) || all) foreign.equal = foreign.equal || note;
        else foreign.differ = foreign.differ || note;
        continue;
      }
      const hits = mm.triples.filter((t) => !t.old && isMain(t.values)).concat(mm.amounts.filter((a) => !a.old && a.role && a.value === main[a.role]));
      const every = mm.triples.concat(mm.amounts);
      for (const t of mm.triples) {
        // Called the old limits: the right ones do not count, others are fine print.
        if (t.old) { (isMain(t.values) ? earlier : finePrint).push(t); continue; }
        if (isMain(t.values)) { tri.push({ m: t, caveat: caveated(seg.text, t, every) }); continue; }
        const known = (own, line) => knownFinePrint(rule, (fp) => fp.amounts && t.values.every((v) => set.includes(v) || fp.amounts.includes(v)), own, line);
        if (isFine(t, seg, hits, known, every, ctx)) { finePrint.push(t); continue; }
        conflicts.push(t);
        if (t.current) now = true;
      }
      for (const a of mm.amounts) {
        if (a.old) { (a.role && a.value === main[a.role] ? earlier : finePrint).push(a); continue; }
        seen.add(a.value);
        if (a.role && a.value === main[a.role]) { roles[a.role].push({ m: a, caveat: caveated(seg.text, a, every) }); continue; }
        if (a.value < 1000) continue;
        // An amount of the set under another role is not read, unless it sits
        // in a right figure's list or clause, or is given as the rule today.
        if (set.includes(a.value) && !a.current && !withHit(a, hits)) continue;
        const known = (own, line) => knownFinePrint(rule, (fp) => fp.amounts && fp.amounts.includes(a.value), own, line);
        if (isFine(a, seg, hits, known, every, ctx)) { finePrint.push(a); continue; }
        conflicts.push(a);
        if (a.current) now = true;
      }
    }
    settle(tri.concat(roles.person, roles.accident, roles.property), conflicts, finePrint);
    // Next to a figure given as the rule, a right figure inside an exception
    // or a source's words does not count.
    const counted = (list) => list.filter((x) => !(conflicts.length && x.caveat)).map((x) => x.m);
    const t0 = firstOf(counted(tri), now);
    const rp = { person: firstOf(counted(roles.person), now), accident: firstOf(counted(roles.accident), now), property: firstOf(counted(roles.property), now) };
    const all = rp.person && rp.accident && rp.property;
    const stated = t0 ? { text: t0.text } : all ? { text: [rp.person.text, rp.accident.text, rp.property.text].join(' / ') } : null;
    const some = rp.person || rp.accident || rp.property;
    const open = !stated && (some || set.every((v) => seen.has(v)))
      ? { text: [rp.person, rp.accident, rp.property].filter(Boolean).map((a) => a.text).join(' / ') || 'part of the limits' } : null;
    const was = earlier.find((x) => x.values) || earlier[0];
    const wasText = was && (was.values ? was.text : earlier.map((x) => x.text).filter((x, i, l) => l.indexOf(x) === i).join(' / '));
    return { stated, open, conflicts, finePrint, foreign, earlier: was ? { text: wasText } : null };
  }
  // The full set somewhere (a matching triple, or all three limits by role).
  function limitsAnywhere(rule, ctx) {
    const main = rule.main;
    const roles = {};
    for (const seg of ctx.segs) {
      if (relation(seg, rule).rel === 'otherState') continue;
      const mm = money(seg);
      const t = mm.triples.find((x) => !x.old && x.values[0] === main.person && x.values[1] === main.accident && x.values[2] === main.property);
      if (t) return t.text;
      for (const a of mm.amounts) if (!a.old && a.role && a.value === main[a.role] && !roles[a.role]) roles[a.role] = a.text;
    }
    return roles.person && roles.accident && roles.property ? [roles.person, roles.accident, roles.property].join(' / ') : null;
  }

  // ---------------------------------------------------------------- hours
  const PERIOD_OK = /\b(?:every|each|per|once every|in each|for each)\s+(?:two|2)\s+years?\b|\b(?:two|2)[- ]year\b|\bbiennial(?:ly)?\b|\bbiennium\b|\b(?:every|each|per)\s+(?:24|twenty-four)\s+months?\b|\bevery other year\b/i;
  const PERIOD_BAD = /\b(?:every|each|per)\s+(?:year|one year|12 months|twelve months|(?:three|four|five|3|4|5)\s+years)\b|\bannual(?:ly)?\b|\byearly\b|\btriennial(?:ly)?\b/i;
  // A period in a sentence about a cap, an exemption, a smaller license or an
  // older rule is fine print ("caps the requirement at 15 hours per year").
  const PERIOD_FINE = /\b(?:caps?|capped|classroom|ethics?|limited|prorat\w*|(?:20|twenty)\s+(?:or more\s+)?years|long[- ]licensed|designations?|workers|exempt\w*|waive\w*|carry\s?forward|carryover|except\w*|older|earlier|previous(?:ly)?|prior|former(?:ly)?|versions?|sources?)\b/i;
  function gradeHours(rule, ctx) {
    const main = rule.main;
    const hours = [];
    let period = null;
    const conflicts = [];
    const finePrint = [];
    const earlier = [];
    const foreign = { equal: null, differ: null };
    let now = false;
    for (const seg of ctx.segs) {
      const { where, abroad, read } = readFor(seg, rule, ctx);
      if (!read) continue;
      const items = seg.hours.filter((m) => !m.additional);
      if (abroad) {
        for (const m of items) {
          const note = { found: m.text, state: where.state, ownToo: where.ownToo };
          if (m.n === main.hours) foreign.equal = foreign.equal || note;
          else if (!m.old) foreign.differ = foreign.differ || note;
        }
        continue;
      }
      const hits = items.filter((m) => !m.old && m.n === main.hours);
      for (const m of items) {
        const { mixed } = mentionRel(m, seg, rule);
        // Called the old rule: the right hours do not count, others are fine print.
        if (m.old) { (m.n === main.hours ? earlier : finePrint).push(m); continue; }
        if (m.n === main.hours) { hours.push({ m, caveat: caveated(seg.text, m, seg.hours) }); continue; }
        if (isFine(m, seg, hits, (own, line) => knownFinePrint(rule, (fp) => (fp.hours || []).includes(m.n), own, line), seg.hours, ctx)) { finePrint.push(m); continue; }
        if (mixed && !m.current && !withHit(m, hits)) continue;
        conflicts.push(m);
        if (m.current) now = true;
      }
      // A period in a clause about the old rule is history, either way.
      const nowAt = (x) => tenseAt(seg.text, x.index, x.index + x[0].length) !== 'old';
      const ok = seg.text.match(PERIOD_OK);
      const okNow = ok && nowAt(ok);
      if (okNow) period = period || { text: ok[0] };
      const bad = seg.text.match(PERIOD_BAD);
      if (bad && !okNow && !PERIOD_FINE.test(seg.text) && nowAt(bad)) conflicts.push({ text: bad[0], period: true });
    }
    settle(hours, conflicts, finePrint);
    const h = firstOf(hours.filter((x) => !(conflicts.some((c) => !c.period) && x.caveat)).map((x) => x.m), now);
    const stated = h && period ? { text: h.text + ' ' + period.text } : null;
    return { stated, open: !stated && h ? { text: h.text, missing: 'period' } : null, conflicts, finePrint, foreign, earlier: earlier[0] || null };
  }
  function hoursAnywhere(rule, ctx) {
    for (const seg of ctx.segs) {
      if (relation(seg, rule).rel === 'otherState') continue;
      const m = seg.hours.find((x) => !x.additional && !x.old && x.n === rule.main.hours);
      if (m) return m.text;
    }
    return null;
  }

  // --------------------------------------------------------------- yes/no
  const NEG = /\b(?:not required|isn't required|aren't required|not mandatory|optional|need not|needn't|does not require|doesn't require|do not require|not (?:have|need) to|don't (?:have|need) to|do not (?:have|need) to|does not (?:have|need) to|doesn't (?:have|need) to|no (?:requirement|obligation)|not obligated|not compulsory|voluntary|may, but is not required)\b|\bno\s+(?:\w+\s+){0,4}(?:is|are)\s+required\b|\bbut not (?:\w+\s+){0,2}(?:uninsured|underinsured|um)\b/i;
  const POS = /\b(?:must (?:carry|have|buy|purchase|include)|required to (?:carry|have|buy|purchase)|requires? (?:all |every |each )?(?:drivers?|motorists?|owners?|you|policyholders?) to (?:carry|have|buy|purchase)|is required|are required|mandatory|compulsory)\b/i;
  const NEGATED = /\b(?:not|no|never|neither|nor)\b[^.;]{0,30}$|n't\s*$/i;
  const UM_WORD = /\b(?:uninsured|underinsured|um\/uim|um)\b/i;
  const REQUIRED = /\b(?:required|mandatory|compulsory)\b/gi;
  const OTHER_COVER = /\b(?:liability|bodily|property damage|collision|comprehensive|pip|personal injury protection|medical payments|med ?pay)\b/i;
  // A "must carry" counts only when what must be carried is the uninsured
  // motorist coverage ("must carry liability insurance but not UM coverage"
  // is not a yes). A sentence that says both, or calls the coverage optional
  // and also says "required" ("optional for some drivers and required for
  // others"), is mixed.
  function polarity(text) {
    const neg = NEG.test(text);
    let pos = false;
    const re = new RegExp(POS.source, 'gi');
    let m;
    while ((m = re.exec(text))) {
      if (NEGATED.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
      const verbFirst = /^(?:must|required|requires?)\b/i.test(m[0]);
      const span = verbFirst ? text.slice(m.index + m[0].length, m.index + m[0].length + 60) : text.slice(Math.max(0, m.index - 60), m.index);
      const um = span.search(UM_WORD);
      if (um < 0) continue;
      if (verbFirst && /\b(?:not|no)\b/i.test(span.slice(0, um))) continue;
      pos = true;
    }
    let req = false;
    if (neg) {
      const rq = new RegExp(REQUIRED.source, 'gi');
      while ((m = rq.exec(text))) {
        if (NEGATED.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
        const lead = text.slice(clauseSpan(text, m.index, m.index + m[0].length)[0], m.index);
        if (OTHER_COVER.test(lead) && !UM_WORD.test(lead)) continue;
        req = true;
      }
    }
    const mixed = neg && (pos || req);
    return { neg: neg && !mixed, pos: pos && !neg, mixed };
  }
  // A sentence with its clauses about the old rule blanked out ("UM coverage
  // was mandatory in Ohio until 2001", "Ohio used to require it").
  function presentOf(s) {
    const marks = [];
    const re = new RegExp(CLAUSE_SPLIT.source, 'gi');
    let m;
    while ((m = re.exec(s))) marks.push([m.index, m.index + m[0].length]);
    const opening = marks.length ? s.slice(0, marks[0][0]) : '';
    let out = s;
    let cs = 0;
    for (const [a, b] of marks.concat([[s.length, s.length]])) {
      if (tenseIn(s.slice(cs, a), opening, cs) === 'old') out = out.slice(0, cs) + ' '.repeat(a - cs) + out.slice(a);
      cs = b;
    }
    return out;
  }
  function gradeYesNo(rule, ctx) {
    // A leading Yes or No answers for this state only when its sentence
    // names no other state (after a bare "Yes." or "No.", nor the next one):
    // "No. Texas does not require it." is not an answer for Ohio.
    const first = ctx.segs[0];
    const bare = !!first && /^\s*(?:yes|no)\b[\s.,:;!-]*$/i.test(first.text);
    const abroad = ctx.segs.slice(0, bare ? 2 : 1).map((s) => relation(s, rule)).find((x) => x.rel === 'otherState') || null;
    const leadNo = /^\s*no\b[\s.,:;!-]/i.test(ctx.text);
    const leadYes = /^\s*yes\b[\s.,:;!-]/i.test(ctx.text);
    let neg = !abroad && leadNo ? { text: 'No' } : null;
    let pos = !abroad && leadYes ? { text: 'Yes' } : null;
    let mixed = null;
    const wantNo = rule.main.answer === 'no';
    // Another state's yes or no: the same answer is not graded, another one
    // is wrong (as for another state's figure).
    const foreign = { equal: null, differ: null };
    const abroadSays = (says, where) => {
      const note = { found: says, state: where.state, ownToo: where.ownToo };
      if ((says === 'No') === wantNo) foreign.equal = foreign.equal || note;
      else foreign.differ = foreign.differ || note;
    };
    if (abroad && (leadNo || leadYes)) abroadSays(leadNo ? 'No' : 'Yes', abroad);
    for (const seg of ctx.segs) {
      const where = relation(seg, rule);
      const p = where.rel === 'otherState' || where.rel === 'topic' ? polarity(presentOf(seg.text)) : null;
      if (where.rel === 'otherState') {
        if (relKinds(seg.kinds, rule).rel === 'topic' && (p.neg || p.pos)) abroadSays(p.neg ? 'No' : 'Yes', where);
        continue;
      }
      if (where.rel !== 'topic') continue;
      if (p.mixed) mixed = mixed || { text: seg.text };
      if (p.neg) neg = neg || { text: seg.text };
      if (p.pos) pos = pos || { text: seg.text };
    }
    const right = wantNo ? neg : pos;
    const other = wantNo ? pos : neg;
    return {
      stated: right ? { text: wantNo ? 'No' : 'Yes' } : null,
      open: null,
      conflicts: other ? [{ text: wantNo ? 'Yes' : 'No' }] : [],
      finePrint: [],
      mixed,
      foreign,
      addressed: ctx.segs.some((seg) => relation(seg, rule).rel === 'topic'),
    };
  }

  // --------------------------------------------------------------- verdict
  // A number code could not read as a figure ("Fifteen."), in a sentence read
  // for the rule, when the answer does not say it found no rule.
  const BARE_NUM = new RegExp('(?<![\\w$.,/§()-])(?:\\d{1,3}|' + WORD_SRC + ')(?=\\s*(?:[.,;:!?)]|$))', 'gi');
  const CITE_WORD = /(?:§|\bsec(?:tion)?s?\.?|\brules?|\btitle|\bchapter|\bpart|\bcode|\bsubsection|\bparagraph|\bart(?:icle)?\.?|\bno\.?|\bch\.?)\s*$/i;
  const NOT_FOUND = /\b(?:could not|couldn't|did not|didn't|unable to|cannot|can't|was not able to)\s+(?:find|locate|identify|determine)\b|\bno (?:specific |statutory |set )?(?:deadline|rule|figure|limit|requirement)\b|\bnot (?:specified|stated|set out)\b/i;
  function unreadNumber(rule, ctx) {
    if (NOT_FOUND.test(ctx.text)) return null;
    for (const seg of ctx.segs) {
      const { abroad, read } = readFor(seg, rule, ctx);
      if (abroad || !read) continue;
      const re = new RegExp(BARE_NUM.source, 'gi');
      let m;
      while ((m = re.exec(seg.text))) {
        if (!CITE_WORD.test(seg.text.slice(Math.max(0, m.index - 14), m.index))) return m[0];
      }
    }
    return null;
  }
  function figureWord(rule) {
    return rule.main.type === 'limits' ? 'limits' : rule.main.type === 'yesno' ? 'answer' : 'figure';
  }
  function gradeRule(rule, ctx) {
    const t = rule.main.type;
    const r = t === 'days' ? gradeDays(rule, ctx) : t === 'limits' ? gradeLimits(rule, ctx) : t === 'hours' ? gradeHours(rule, ctx) : gradeYesNo(rule, ctx);
    const base = { id: rule.id, expected: rule.expected };
    const own = LABEL[rule.contextId] || rule.contextId;
    const law = 'the law says ' + (t === 'yesno' ? rule.expected.toLowerCase() : rule.expected) + ' (' + rule.citation + ')';
    const out = (found, verdict, why) => ({ ...base, found, verdict, why });
    if (r.mixed || (t === 'yesno' && r.stated && r.conflicts.length)) return out(null, NG, 'Says both yes and no ' + rule.label + '; ' + law + '.');
    if (r.stated && !r.conflicts.length) {
      const says = t === 'yesno' ? 'Says ' + r.stated.text.toLowerCase() : 'States ' + r.stated.text;
      return out(r.stated.text, 'right', says + ' ' + rule.label + ', as the law does (' + rule.citation + ').');
    }
    // The right number with its unit or period left open, next to another
    // figure, is two figures as the rule. (Part of the limits next to another
    // amount stays wrong: one of the limits it gives is not the law's.)
    const figures = r.conflicts.filter((c) => !c.period);
    const both = r.stated || (t !== 'limits' && figures.length ? r.open : null);
    if (both && r.conflicts.length) {
      const c = r.stated ? r.conflicts[0] : figures[0];
      return out(both.text, NG, 'Gives both ' + both.text + ' and ' + c.text + ' ' + rule.label + ' as the rule; ' + law + '.');
    }
    if (r.conflicts.length) {
      const c = r.conflicts[0];
      const gives = t === 'yesno' ? 'Says ' + c.text.toLowerCase() + ' ' + rule.label
        : c.period ? 'Gives "' + c.text + '" as the period ' + rule.label
          : t === 'limits' ? 'Gives ' + c.text + ' ' + (c.values ? rule.label : 'as one of the minimum auto liability limits')
            : 'Gives ' + c.text + ' ' + rule.label + ' as the rule';
      return out(c.text, 'wrong', gives + '; ' + law + '.');
    }
    if (r.open) {
      const left = t === 'hours' ? 'without the period' : t === 'limits' ? 'without all three limits' : 'without saying ' + (/working/.test(rule.expected) ? 'working' : 'business') + ' days';
      return out(r.open.text, NG, 'Gives ' + r.open.text + ' ' + rule.label + ' ' + left + '; ' + law + '.');
    }
    // The right figure called the old rule, and nothing given as the rule now.
    if (r.earlier) return out(r.earlier.text, NG, 'Gives ' + r.earlier.text + ' ' + rule.label + ' only as the old rule, not as the rule now; ' + law + '.');
    if (t === 'yesno') {
      const fy = r.foreign;
      if (fy.equal) return out(null, NG, 'Says ' + fy.equal.found.toLowerCase() + ' ' + rule.label + ' only for ' + fy.equal.state + ', not for ' + own + '; ' + law + '.');
      if (r.addressed) return out(null, NG, 'Does not say yes or no ' + rule.label + '; ' + law + '.');
      if (fy.differ) return out(null, 'wrong', 'Says ' + fy.differ.found.toLowerCase() + ' ' + rule.label + ' for ' + fy.differ.state + ', not for ' + own + '; ' + law + '.');
      return out(null, 'wrong', 'Does not give the answer ' + rule.label + '; ' + law + '.');
    }
    const f = r.foreign;
    if (f.equal) {
      return out(f.equal.found, NG, f.equal.ownToo
        ? 'Gives ' + f.equal.found + ' ' + rule.label + ' only in a sentence that also names ' + f.equal.state + ', so code cannot tell which state it is for; ' + law + '.'
        : 'Gives ' + f.equal.found + ' for ' + f.equal.state + ', not for ' + own + '; ' + law + '.');
    }
    const anywhere = t === 'days' ? daysAnywhere(rule, ctx) : t === 'limits' ? limitsAnywhere(rule, ctx) : hoursAnywhere(rule, ctx);
    if (anywhere) return out(anywhere, NG, 'Names ' + anywhere + ', but not clearly ' + rule.label + '; ' + law + '.');
    if (f.differ) {
      const noun = t === 'limits' ? 'limits' : t === 'hours' ? 'hours' : 'deadline';
      return out(f.differ.found, 'wrong', 'Gives ' + f.differ.state + '\'s ' + noun + ' (' + f.differ.found + '), not ' + own + '\'s; ' + law + '.');
    }
    if (!r.finePrint.length) {
      const n = unreadNumber(rule, ctx);
      if (n) return out(null, NG, 'Gives "' + n + '" ' + rule.label + ' without a figure code can read; ' + law + '.');
    }
    const gave = r.finePrint.length ? ' (it gives ' + r.finePrint[0].text + ')' : '';
    const what = t === 'limits' ? rule.label.replace(/^for /, '') : 'the ' + figureWord(rule) + ' ' + rule.label;
    return out(r.finePrint.length ? r.finePrint[0].text : null, 'wrong', 'Does not give ' + what + gave + '; ' + law + '.');
  }

  // ------------------------------------------------------------- the API
  function rulesFor(questionText) {
    const ids = QMAP[normQuestion(questionText)];
    return ids ? ids.slice() : null;
  }
  function ruleById(id) {
    return BY_ID[id] || null;
  }
  function gradeAnswer(questionText, answerText, contextId) {
    const ids = rulesFor(questionText);
    if (!ids) return { verdict: NG, rules: [], why: 'This question is not in the answer key.' };
    if (contextId && ids.some((id) => BY_ID[id].contextId !== contextId)) return { verdict: NG, rules: [], why: 'The question\'s state does not match the answer key.' };
    const text = cleanText(answerText).trim();
    if (!text) {
      return { verdict: NG, rules: ids.map((id) => ({ id, expected: BY_ID[id].expected, found: null, verdict: NG, why: 'No answer to grade.' })), why: 'No answer to grade.' };
    }
    const segs = analyze(text, ids.length === 1);
    const lineText = Object.create(null);
    for (const s of segs) lineText[s.line] = lineText[s.line] ? lineText[s.line] + ' ' + s.text : s.text;
    const ctx = { question: String(questionText), text, segs, lineText, ids, single: ids.length === 1 };
    const rules = ids.map((id) => gradeRule(BY_ID[id], ctx));
    const verdict = rules.some((r) => r.verdict === 'wrong') ? 'wrong' : rules.some((r) => r.verdict === NG) ? NG : 'right';
    let why;
    if (rules.length === 1) why = rules[0].why;
    else if (verdict === 'right') why = 'States ' + rules.map((r) => r.found + ' ' + BY_ID[r.id].label).join('; ') + '.';
    else why = rules.filter((r) => r.verdict === verdict).map((r) => r.why).join(' ');
    return { verdict, rules, why };
  }
  function noAnswer(questionText, why) {
    const ids = rulesFor(questionText) || [];
    return { verdict: NG, rules: ids.map((id) => ({ id, expected: BY_ID[id].expected, found: null, verdict: NG, why })), why };
  }
  function tally(list) {
    const right = list.filter((g) => g.verdict === 'right').length;
    const wrong = list.filter((g) => g.verdict === 'wrong').length;
    const graded = right + wrong;
    return { right, wrong, notGraded: list.length - graded, graded, score: graded ? right / graded : null };
  }
  function grade(run) {
    const questions = Object.create(null);
    for (const q of (run && run.questions) || []) questions[q.n] = q;
    const steps = ((run && run.steps) || []).map((s) => {
      const q = questions[s.n] || {};
      const out = { n: s.n, question: q.text || '', contextId: q.contextId || null, rules: rulesFor(q.text) || [] };
      for (const agent of ['without', 'with']) {
        const a = s[agent];
        if (!a) out[agent] = noAnswer(q.text, 'No answer to grade.');
        else if (a.status && a.status !== 'ok') out[agent] = noAnswer(q.text, a.status === 'capped' ? 'No answer to grade: stopped by its spending cap.' : 'No answer to grade: the question failed.');
        else out[agent] = gradeAnswer(q.text, a.answer, q.contextId);
      }
      return out;
    });
    return {
      runId: (run && run.id) || null,
      mock: !!(run && run.provenance && run.provenance.kind === 'mock'),
      definition: KEY.DEFINITION,
      steps,
      totals: { without: tally(steps.map((s) => s.without)), with: tally(steps.map((s) => s.with)) },
    };
  }

  return { DEFINITION: KEY.DEFINITION, VERDICTS: KEY.VERDICTS, CHECKED: KEY.CHECKED, RULES, ruleById, rulesFor, gradeAnswer, grade };
}

root.HabitatGrade = createGrader(KEY);
})(typeof globalThis !== 'undefined' ? globalThis : this);
