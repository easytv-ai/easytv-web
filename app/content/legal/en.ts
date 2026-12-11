import type { LegalBuilder, LegalSection } from './types'

const LEGAL_UPDATED_AT = 'September 7, 2026'

export const buildEnLegalDocuments: LegalBuilder = (contactEmail, siteName = 'EasyTV') => {
  const SITE_NAME = siteName
  const CONTACT = contactEmail ? `email ${contactEmail}` : 'the contact methods published on this platform'

  const termsDocument = {
    title: 'Terms of Service',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `Welcome to ${SITE_NAME}. ${SITE_NAME} is an AI video and multimedia creation platform that provides this website and related online services (the “Platform” or “we”).`,
      'By registering, signing in, or using the Platform, you confirm that you have read and agree to these Terms. If you do not agree, please stop using the Platform.',
    ],
    sections: [
      {
        title: '1. Scope',
        paragraphs: [
          `These Terms apply to your registration, sign-in, creation, publishing, storage, sharing, and other related activities on ${SITE_NAME}.`,
          'The Privacy Policy, AI Feature Guidelines, and other rules published by the Platform form part of these Terms.',
        ],
      },
      {
        title: '2. The service',
        paragraphs: [
          'The Platform provides AI-assisted generation, editing, and management of text, images, video, and audio. The features actually offered in the product control.',
          'AI-generated content is inherently uncertain. We do not warrant that results are accurate, complete, fit for a particular purpose, or non-infringing. You must judge and bear the risk of use.',
          'We may adjust, upgrade, suspend, or discontinue features as needed and will notify you by announcement or in-product notice.',
        ],
      },
      {
        title: '3. Accounts and security',
        items: [
          'Register with true, lawful, and valid information and keep your details accurate.',
          'You are responsible for keeping your account and credentials safe, and for losses caused by poor custody.',
          'Do not transfer, lend, rent, or sell your account without the Platform’s permission.',
          `If your account is abnormal or compromised, contact us through ${CONTACT}.`,
        ],
      },
      {
        title: '4. Acceptable use',
        paragraphs: ['When using the Platform, you must not:'],
        items: [
          'Violate laws, regulations, regulatory policy, or public order and morals;',
          'Spread illegal, harmful, violent, terrorist, obscene, pornographic, gambling, or fraud-related information;',
          'Infringe others’ intellectual property, portrait, privacy, reputation, or other lawful rights;',
          'Create or spread deepfakes that may mislead the public, or fail to label AI-generated content as required by law;',
          'Attack, scrape, or interfere with the Platform, or bypass limits to obtain data unlawfully;',
          'Farm, cheat, bulk-register, waste compute in bad faith, or otherwise disrupt the Platform.',
        ],
      },
      {
        title: '5. Content and intellectual property',
        subsections: [
          {
            title: '5.1 Your content',
            paragraphs: [
              'Intellectual property in content you upload, enter, publish, or generate (including prompts, reference media, and outputs) is determined by applicable law and any agreement between us.',
              'To provide storage, display, generation, transcoding, backup, and safety review, you grant us a non-exclusive, worldwide, royalty-free, limited license solely to operate the Platform and improve the service. This does not affect rights you have under law.',
            ],
          },
          {
            title: '5.2 Platform content',
            paragraphs: [
              'The Platform’s interface, software, trademarks, documentation, templates, and other content we own are protected by law. Do not copy, modify, distribute, or use them commercially without written permission.',
            ],
          },
        ],
      },
      {
        title: '6. AI-generated content',
        paragraphs: [
          'Use of AI features must follow the AI Feature Guidelines. Prompts and reference media must have a lawful source.',
          'Do not use generated content directly in medical, legal, financial, or other licensed professional settings without human verification.',
          'When you publish or use content commercially, you must prominently label it as AI-generated where the law requires, and you bear the related responsibility.',
        ],
      },
      {
        title: '7. Paid features and virtual benefits',
        paragraphs: [
          'Some features require membership, credits, compute packs, or other virtual benefits. Prices and rules are those shown on the purchase page.',
          'Virtual benefits are generally not transferable or redeemable for cash. Refunds are not supported except where required by law or clearly stated by the Platform.',
          'If your account is restricted for violating these Terms, virtual benefits are handled under Platform rules and applicable law.',
        ],
      },
      {
        title: '8. Privacy',
        paragraphs: [
          'We take personal information seriously. See the Privacy Policy for details.',
        ],
      },
      {
        title: '9. Changes and termination',
        items: [
          'Service may be interrupted or delayed for maintenance, upgrades, faults, or force majeure. We will work to restore it.',
          'If you violate these Terms, we may warn you, limit features, delete content, or suspend or terminate the service.',
          'You may request account deletion through settings or support. After deletion, personal information is handled under the Privacy Policy.',
        ],
      },
      {
        title: '10. Disclaimers',
        paragraphs: [
          'To the extent permitted by law, the Platform is provided “as is,” without warranties of continuous availability, error-free operation, or fitness for a particular purpose.',
          'We are not liable for losses caused by user content, AI outputs, third-party services, network faults, or force majeure, except where the law requires otherwise.',
          'Our total liability is capped at the fees you actually paid in the twelve months before the dispute (or RMB 100 if you have not paid), except where the law requires otherwise.',
        ],
      },
      {
        title: '11. Changes to these Terms',
        paragraphs: [
          'We may revise these Terms and notify you by announcement or similar means. Continued use means you accept the changes. If you disagree, stop using the Platform and delete your account.',
        ],
      },
      {
        title: '12. Governing law and disputes',
        paragraphs: [
          'These Terms are governed by the laws of mainland China.',
          'Disputes should be resolved through friendly consultation. If that fails, they may be brought before a court with jurisdiction.',
        ],
      },
      {
        title: '13. Contact us',
        paragraphs: [
          `If you have questions, contact us through ${CONTACT}.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  const privacyDocument = {
    title: 'Privacy Policy',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `${SITE_NAME} takes protection of your personal information seriously. We process it lawfully, fairly, as needed, and in good faith, and we take reasonable security measures.`,
      `Using ${SITE_NAME} means you agree to this Policy. Please read it before you use the Platform.`,
    ],
    sections: [
      {
        title: '1. Information we collect',
        subsections: [
          {
            title: '1.1 Information you provide',
            items: [
              'Account details: email, verification codes, password (stored encrypted), nickname, avatar, and similar;',
              'Sign-in verification: third-party authorization (such as WeChat) and verification used when binding an email;',
              'Creation data: prompts, reference media, project data, and feedback;',
              'Transaction data: orders, top-up and spend records, and invoicing details if you request an invoice;',
              'Support data: contact details and issue descriptions you send us.',
            ],
          },
          {
            title: '1.2 Information we collect automatically',
            items: [
              'Device and logs: IP address, browser type, operating system, access time, page records, crash logs;',
              'Cookies and similar: used to keep you signed in, remember theme, and run analytics;',
              'Usage: feature clicks, generation task types, and similar, to improve the product and keep it safe.',
            ],
          },
        ],
      },
      {
        title: '2. How we use information',
        items: [
          'Provide and improve core features such as accounts, generation, and storage;',
          'Identity checks, security, and detecting unusual activity;',
          'Handle orders, billing, and support requests;',
          'Send service notices, security alerts, and product information you have agreed to receive;',
          'Run anonymized analytics to improve the product;',
          'Comply with law and cooperate with lawful investigations by competent authorities.',
        ],
      },
      {
        title: '3. Sharing and disclosure',
        paragraphs: [
          'We do not sell your personal information. We may share or disclose it only in these cases:',
        ],
        items: [
          'With your clear consent;',
          'With necessary partners such as cloud, payment, email, and AI compute providers, and only for the purposes in this Policy;',
          'If information must transfer in a merger or acquisition, the successor must remain bound by this Policy;',
          'When required to meet legal duties or to protect users or public safety;',
          'De-identified data that cannot identify a person, for statistics or analysis.',
        ],
      },
      {
        title: '4. Cookies and similar technologies',
        paragraphs: [
          'We use cookies, local storage, and similar tools to keep sign-in state and theme preferences. You may clear or refuse cookies, but some features may stop working.',
        ],
      },
      {
        title: '5. Storage and security',
        items: [
          'Personal information is stored in mainland China. Cross-border transfers will obtain consent or complete required procedures under law.',
          'We keep information only as long as needed for the stated purposes, except where law requires otherwise.',
          'We use encrypted transport, access control, and similar measures. Please keep your credentials safe.',
          'If a security incident occurs, we will notify you as required by law and take remedial steps.',
        ],
      },
      {
        title: '6. Your rights',
        paragraphs: [
          'Where applicable law allows, you may access, copy, correct, delete, close your account, or withdraw consent through account settings or by emailing us.',
          `Contact us through ${CONTACT}. After we verify your identity, we will respond within a reasonable time.`,
        ],
      },
      {
        title: '7. Children',
        paragraphs: [
          `${SITE_NAME} is intended mainly for adults. Minors should use it under a guardian’s guidance.`,
          'If we learn that we collected a minor’s information without a guardian’s consent, we will delete it promptly.',
        ],
      },
      {
        title: '8. Policy updates',
        paragraphs: [
          'We may update this Policy. Material changes will be posted on the site. Continued use after an update means you accept it.',
        ],
      },
      {
        title: '9. Contact us',
        paragraphs: [
          `For privacy questions, contact us through ${CONTACT}.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  const aiGuidelinesDocument = {
    title: 'AI Feature Guidelines',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `${SITE_NAME} provides AI generation and editing for text, images, video, and audio. Please read and follow these Guidelines before use.`,
      'These Guidelines supplement the Terms of Service. Violations may lead to content removal, feature limits, or account bans.',
    ],
    sections: [
      {
        title: '1. Scope',
        paragraphs: [
          `These Guidelines apply to all AI features on ${SITE_NAME}, including text-to-video, image-to-video, image generation, text generation, audio processing, canvas workflows, and Agent creation.`,
          'Using those capabilities on the web or through other access methods is covered.',
        ],
      },
      {
        title: '2. Principles',
        items: [
          'Stay lawful and follow applicable laws and regulations;',
          'Do not generate false information, rumors, or content that misleads the public;',
          'Do not infringe others’ intellectual property, portrait, privacy, or reputation;',
          'Do not generate content that endangers personal safety, incites violence, promotes hate, or harms minors;',
          'When you publish AI content, label it prominently as required by law.',
        ],
      },
      {
        title: '3. Prohibited uses',
        paragraphs: ['You must not use AI features to, among other things:'],
        items: [
          'Create or spread obscene, pornographic, gambling, drug, or terrorist illegal information;',
          'Forge another person’s voice, likeness, or identity for fraud, harassment, or defamation;',
          'Generate content that infringes trademarks, copyrights, patents, or trade secrets;',
          'Use copyrighted characters, films, music, trademarks, or similar without authorization;',
          'Spread unverified medical or financial advice, or disrupt public order;',
          'Bypass safety policies, or bulk-generate spam, ads, or malware;',
          'Resell Platform capabilities commercially without authorization, or train competing models (unless we agree in writing).',
        ],
      },
      {
        title: '4. Media and rights',
        items: [
          'Reference media you upload should be your own work, licensed to you, or otherwise lawful to use;',
          'Using another person’s likeness, voice, or other identifying features requires authorization, except where the law says otherwise;',
          'Do not upload media that contains sensitive personal data, state secrets, or unauthorized private content;',
          'You must ensure prompts, media, and outputs do not violate third-party terms or Platform rules.',
        ],
      },
      {
        title: '5. Using generated content',
        items: [
          'AI output is for reference only and does not represent the Platform’s views;',
          'When publishing on social media, ads, news, or similar, add a label such as “AI-generated”;',
          'Do not present AI content as real footage or human-made original work;',
          'Before public campaigns, legal, medical, or other high-stakes use, have a person review it and consult professionals.',
        ],
      },
      {
        title: '6. Review',
        paragraphs: [
          'We may review inputs and outputs with automated checks and human sampling. We may refuse to generate, store, or display content that appears to violate these rules.',
          'When we receive a complaint or a regulator’s request, we may delete, block, or restrict accounts as required by law.',
        ],
      },
      {
        title: '7. Responsibility',
        paragraphs: [
          'You are legally responsible for content and consequences that come from your use of AI features. If a violation causes third-party claims or Platform losses, you must cover them.',
          'The Platform does not warrant that AI output is lawful or accurate. Assess the risk before you publish or use it.',
        ],
      },
      {
        title: '8. Updates',
        paragraphs: [
          'We may update these Guidelines and post them on the site. Please check the latest version from time to time.',
        ],
      },
      {
        title: '9. Contact us',
        paragraphs: [
          `For questions about these Guidelines or infringement complaints, contact us through ${CONTACT}, and include your contact details, a link to the content, and a description.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  return { termsDocument, privacyDocument, aiGuidelinesDocument }
}
