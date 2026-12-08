import type { DemoPreset } from "@/lib/types";

export const demoPresets: DemoPreset[] = [
  {
    id: "codeverter",
    title: "Codeverter Poster",
    format: "Poster",
    description: "An internal poster introducing an AI-assisted code conversion pilot.",
    materialText:
      "CODEVERTER | Move legacy code forward. Join our AI-assisted code conversion pilot. Bring a small, non-sensitive sample and learn how to review the output. Pilot briefing: 18 June, 10.00 am, Menara TNB. Register via DA ENGAGE by 14 June. AI-generated code must be reviewed and tested by a qualified engineer before use. Do not upload Sulit, Terhad or personal data.",
    result: {
      evaluations: [
        {
          personaId: "corporate",
          hitScore: 8.3,
          immediateReaction: "The governance guardrails and a clear registration deadline make this feel like a controlled pilot, not an open-ended AI promise.",
          whatWorks: ["TNB internal channel and venue are clear.", "Human review and data-classification warnings are explicit.", "A named date and deadline support action."],
          whatFails: ["Add the issuing division header and approved Better. Brighter. branding.", "Link the TNB AI Power Index KPI if this pilot reports measurable outcomes."],
          idealHook: "Explore a safer path for legacy code—with human review at every step.",
          mustHaves: ["Approved branding", "Clear pilot owner and success measures", "Human UAT and data controls"],
          avoid: ["Claims that AI output is production-ready", "Uploading Sulit, Terhad or personal data"]
        },
        {
          personaId: "engineer",
          hitScore: 7.1,
          immediateReaction: "Promising, provided the technical scope and supported languages are published before registration.",
          whatWorks: ["The review-and-test requirement is responsible.", "The pilot asks for a small sample rather than a full migration."],
          whatFails: ["List supported languages, repositories and file limits.", "Explain how output quality will be measured and what is out of scope."],
          idealHook: "Test a bounded code-conversion workflow against your own engineering checks.",
          mustHaves: ["Supported formats and languages", "Evaluation criteria and source references", "Clear data boundaries"],
          avoid: ["Unqualified accuracy claims", "Examples unrelated to enterprise engineering"]
        },
        {
          personaId: "customer-facing",
          hitScore: 6.7,
          immediateReaction: "I understand the event, but I need to know whether this is relevant to my work before I spend time registering.",
          whatWorks: ["Time, venue and registration deadline are easy to find.", "The wording avoids promising fully automated results."],
          whatFails: ["State the intended audience and expected session duration.", "Provide a contact for questions and a mobile-friendly registration link."],
          idealHook: "A practical 45-minute introduction to responsible code conversion.",
          mustHaves: ["Audience and duration", "One-tap registration", "Plain-language explanation"],
          avoid: ["Assuming every employee writes code", "Unexplained technical acronyms"]
        },
        {
          personaId: "field-ops",
          hitScore: 5.9,
          immediateReaction: "This sounds like an HQ engineering session—not something I can use between site jobs.",
          whatWorks: ["The date and venue are stated.", "The warning not to upload restricted information is direct."],
          whatFails: ["Say who should attend; field teams may otherwise assume this is for them.", "If a mobile briefing exists, provide a QR code that works outside the intranet."],
          idealHook: "For teams maintaining business software: try a controlled code-conversion pilot.",
          mustHaves: ["Audience stated up front", "Accessible mobile information", "Short, practical wording"],
          avoid: ["Implying this helps with field equipment or safety tasks"]
        }
      ],
      executiveSummary: {
        overallHitScore: 7.0,
        readinessStatus: "Minor Revisions Needed",
        strengths: ["Strong governance language and clear deadlines.", "The pilot is framed as assisted work with human review."],
        criticalBlockers: ["Technical scope, supported formats and success measures are missing.", "Approved issuing-division branding should be verified."],
        recommendedAction: "Add scope and pilot-owner details, verify branding, then circulate to the intended technical audience."
      }
    }
  },
  {
    id: "weknow-pi",
    title: "weKNOW π Promo",
    format: "Short Promo Video",
    description: "A short internal promo inviting staff to explore a new knowledge assistant.",
    materialText:
      "weKNOW π: Find trusted answers faster. Search approved internal guidance, discover related resources, and get cited answers from one place. Try the pilot on your TNB-managed device. Do not enter customer personal data or documents classified Sulit or Terhad. Pilot access closes 30 September. See DA ENGAGE for the quick-start guide and support contact.",
    result: {
      evaluations: [
        {
          personaId: "corporate",
          hitScore: 8.2,
          immediateReaction: "The approved-source framing and data warning are reassuring; I would verify the ownership and governance links before launch.",
          whatWorks: ["Clear action and closing date.", "Appropriate warning for PII and restricted information.", "DA ENGAGE quick-start and support route are signposted."],
          whatFails: ["Include an issuing division and Better. Brighter. brand treatment.", "Add the AI Power Index KPI or explain how pilot value is being measured."],
          idealHook: "Trusted internal knowledge, with sources you can check.",
          mustHaves: ["Named owner", "Approved branding", "Accessible privacy and support information"],
          avoid: ["Suggesting citations guarantee correctness", "Uploading Sulit, Terhad or PII"]
        },
        {
          personaId: "engineer",
          hitScore: 7.3,
          immediateReaction: "Useful concept. Show a real cited answer and explain which repositories are indexed and how freshness is managed.",
          whatWorks: ["Trusted sources and citations are emphasized.", "Use is limited to TNB-managed devices."],
          whatFails: ["Clarify supported file formats and upload limits, if file upload is available.", "Define source coverage, update cadence and SCADA/grid-data exclusions."],
          idealHook: "Get a cited starting point from approved engineering guidance.",
          mustHaves: ["Visible citations", "Source coverage and freshness", "Explicit operational-data boundaries"],
          avoid: ["Treating generated answers as authoritative engineering instructions"]
        },
        {
          personaId: "customer-facing",
          hitScore: 7.6,
          immediateReaction: "This could save time between customers if the tariff circulars and NEM guidance are actually in scope.",
          whatWorks: ["The quick-start guide is easy to find.", "A support contact and clear pilot deadline reduce friction."],
          whatFails: ["Show examples for tariff circulars, NEM/solar and commercial deposits.", "Explain whether the pilot works on mobile or only the counter PC."],
          idealHook: "Find the right circular, then give customers a clearer answer.",
          mustHaves: ["Current customer-service examples", "Mobile and counter-PC instructions", "Short onboarding time"],
          avoid: ["Using unverified or outdated tariff examples"]
        },
        {
          personaId: "field-ops",
          hitScore: 6.9,
          immediateReaction: "Could help me find a manual quickly, but only if it opens on mobile data and the answer shows where it came from.",
          whatWorks: ["Fast search and cited answers are practical benefits.", "A quick-start guide is already planned."],
          whatFails: ["Show a phone screen and a QR code to the guide.", "Confirm access away from the office network and list field-safe source material."],
          idealHook: "Find the right approved manual before the next job.",
          mustHaves: ["Mobile-friendly demo", "Citations that open without VPN", "Short, scannable instructions"],
          avoid: ["Intranet-only paths presented as universally accessible"]
        }
      ],
      executiveSummary: {
        overallHitScore: 7.5,
        readinessStatus: "Ready to Publish",
        strengths: ["The core value proposition is easy to understand.", "Data handling and pilot timing are clearly stated."],
        criticalBlockers: ["Show what source collections are available and how answers are cited.", "Confirm device/network access for frontline teams."],
        recommendedAction: "Add one role-relevant demo per audience and confirm source, access and data-governance boundaries."
      }
    }
  },
  {
    id: "pmbb",
    title: "PMBB E-Learning Masterclass",
    format: "WhatsApp / Email Copy",
    description: "An invitation to a short learning module for customer-facing teams.",
    materialText:
      "Jom lengkapkan PMBB E-Learning Masterclass! Modul 1: memahami pekeliling tarif dan soalan pelanggan. Anggaran masa: 20 minit. Boleh diakses melalui Learning Hub menggunakan counter PC atau telefon bimbit. Sila lengkapkan sebelum 21 Jun. Perlukan bantuan? Hubungi Learning Support di ext. 4567.",
    result: {
      evaluations: [
        {
          personaId: "corporate",
          hitScore: 7.8,
          immediateReaction: "The audience, duration and deadline are present. I would align the BM editorial style and add the issuing team.",
          whatWorks: ["Completion deadline and support contact are specific.", "The subject is clearly relevant to customer service."],
          whatFails: ["Use DBP-standard phrasing consistently and include the issuing division.", "Link to the official Learning Hub entry rather than relying on a generic name."],
          idealHook: "A focused 20-minute refresher for clearer customer conversations.",
          mustHaves: ["Approved BM copy", "Issuing team", "Direct Learning Hub link"],
          avoid: ["Unverified claims about mandatory completion"]
        },
        {
          personaId: "engineer",
          hitScore: 6.7,
          immediateReaction: "Clear enough for the target group, though the content owner and source date for tariff guidance should be stated.",
          whatWorks: ["Duration and delivery channel are explicit.", "A support contact is provided."],
          whatFails: ["Identify the tariff circular version covered.", "State how often the module will be updated when guidance changes."],
          idealHook: "Refresh your tariff guidance using the latest approved circular.",
          mustHaves: ["Source/version date", "Content owner", "Update process"],
          avoid: ["Undated tariff examples"]
        },
        {
          personaId: "customer-facing",
          hitScore: 8.9,
          immediateReaction: "Twenty minutes is manageable, and it tells me exactly where to open it on either device.",
          whatWorks: ["Practical topic and realistic duration.", "Both counter PC and mobile access are called out.", "Deadline and support extension are easy to act on."],
          whatFails: ["Add a direct link or QR code so I can open the module between customers."],
          idealHook: "20 minutes to feel more confident with tariff questions.",
          mustHaves: ["Direct Learning Hub link", "Mobile and counter-PC access", "Current customer examples"],
          avoid: ["Long sign-in instructions or vague time estimates"]
        },
        {
          personaId: "field-ops",
          hitScore: 5.8,
          immediateReaction: "This is aimed at counter teams, so I need to know whether it applies to my role before I set aside 20 minutes.",
          whatWorks: ["The time estimate and deadline are clear.", "The support contact is easy to spot."],
          whatFails: ["Name the intended teams in the opening line.", "Clarify whether Learning Hub is available on personal mobile data."],
          idealHook: "For Kedai Tenaga teams: a 20-minute tariff refresher.",
          mustHaves: ["Audience stated plainly", "Mobile access confirmation", "Short instructions"],
          avoid: ["Assuming every frontline role uses a counter PC"]
        }
      ],
      executiveSummary: {
        overallHitScore: 7.3,
        readinessStatus: "Minor Revisions Needed",
        strengths: ["A concrete module duration makes the request easy to plan.", "Customer service staff get clear device and support guidance."],
        criticalBlockers: ["The source/version date for tariff guidance is not stated.", "Add a direct link and verify DBP wording before sending."],
        recommendedAction: "Confirm the current circular version, add a direct Learning Hub link, and route the BM copy for editorial review."
      }
    }
  }
];
