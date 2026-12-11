import type { LegalBuilder, LegalSection } from './types'

const LEGAL_UPDATED_AT = '7 septembre 2026'

export const buildFrLegalDocuments: LegalBuilder = (contactEmail, siteName = 'EasyTV') => {
  const SITE_NAME = siteName
  const CONTACT = contactEmail ? `e-mail ${contactEmail}` : 'les moyens de contact indiqués sur cette plateforme'

  const termsDocument = {
    title: 'Conditions d’utilisation',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `Bienvenue sur ${SITE_NAME}. ${SITE_NAME} est une plateforme de création vidéo et multimédia par IA, qui propose ce site et des services en ligne associés (la « Plateforme » ou « nous »).`,
      'En vous inscrivant, en vous connectant ou en utilisant la Plateforme, vous confirmez avoir lu et accepté les présentes Conditions. Si vous n’êtes pas d’accord, cessez d’utiliser la Plateforme.',
    ],
    sections: [
      {
        title: '1. Champ d’application',
        paragraphs: [
          `Les présentes Conditions s’appliquent à votre inscription, connexion, création, publication, stockage, partage et aux autres activités liées sur ${SITE_NAME}.`,
          'La Politique de confidentialité, les Règles d’usage des fonctions IA et les autres règles publiées par la Plateforme en font partie.',
        ],
      },
      {
        title: '2. Le service',
        paragraphs: [
          'La Plateforme propose la génération, l’édition et la gestion assistées par IA de textes, images, vidéos et audios. Les fonctions réellement disponibles dans le produit font foi.',
          'Le contenu généré par IA est par nature incertain. Nous ne garantissons pas qu’il soit exact, complet, adapté à un usage particulier ou non contrefaisant. Vous en assumez le risque.',
          'Nous pouvons ajuster, mettre à jour, suspendre ou arrêter des fonctions et vous en informer par annonce ou notification dans le produit.',
        ],
      },
      {
        title: '3. Comptes et sécurité',
        items: [
          'Inscrivez-vous avec des informations vraies, licites et valides, et maintenez-les à jour.',
          'Vous êtes responsable de la conservation de votre compte et de vos identifiants, ainsi que des pertes dues à une mauvaise garde.',
          'Ne cédez, ne prêtez, ne louez ni ne vendez votre compte sans autorisation de la Plateforme.',
          `En cas d’anomalie ou de piratage, contactez-nous via ${CONTACT}.`,
        ],
      },
      {
        title: '4. Usage acceptable',
        paragraphs: ['En utilisant la Plateforme, vous ne devez pas :'],
        items: [
          'Violer les lois, la réglementation ou l’ordre public ;',
          'Diffuser des informations illégales, nuisibles, violentes, terroristes, obscènes, pornographiques, liées aux jeux d’argent ou à la fraude ;',
          'Porter atteinte à la propriété intellectuelle, au droit à l’image, à la vie privée, à la réputation ou à d’autres droits d’autrui ;',
          'Créer ou diffuser des deepfakes susceptibles d’induire le public en erreur, ou omettre le marquage légal du contenu généré par IA ;',
          'Attaquer, extraire ou perturber la Plateforme, ou contourner des limites pour obtenir des données illicitement ;',
          'Tricher, créer des comptes en masse, gaspiller de la puissance de calcul ou troubler l’ordre de la Plateforme.',
        ],
      },
      {
        title: '5. Contenu et propriété intellectuelle',
        subsections: [
          {
            title: '5.1 Votre contenu',
            paragraphs: [
              'La propriété intellectuelle du contenu que vous téléversez, saisissez, publiez ou générez (y compris prompts, médias de référence et résultats) est déterminée par le droit applicable et nos accords.',
              'Pour le stockage, l’affichage, la génération, le transcodage, la sauvegarde et le contrôle de sécurité, vous nous accordez une licence limitée, non exclusive, mondiale et gratuite, uniquement pour exploiter et améliorer la Plateforme, sans porter atteinte à vos droits légaux.',
            ],
          },
          {
            title: '5.2 Contenu de la Plateforme',
            paragraphs: [
              'L’interface, les logiciels, marques, documents et modèles dont nous sommes titulaires sont protégés. Sans autorisation écrite, il est interdit de les copier, modifier, diffuser ou d’en faire un usage commercial.',
            ],
          },
        ],
      },
      {
        title: '6. Contenu généré par IA',
        paragraphs: [
          'L’usage des fonctions IA doit respecter les Règles d’usage des fonctions IA. Les prompts et médias de référence doivent avoir une source licite.',
          'N’utilisez pas le contenu généré directement dans des contextes médicaux, juridiques ou financiers nécessitant une qualification, sans vérification humaine.',
          'En cas de publication ou d’usage commercial, marquez clairement le contenu comme généré par IA lorsque la loi l’exige, et assumez-en la responsabilité.',
        ],
      },
      {
        title: '7. Fonctions payantes et avantages virtuels',
        paragraphs: [
          'Certaines fonctions nécessitent un abonnement, des crédits, des packs de calcul ou d’autres avantages virtuels. Les prix et règles sont ceux de la page d’achat.',
          'Les avantages virtuels ne sont en principe ni cessibles ni convertibles en espèces. Aucun remboursement, sauf obligation légale ou mention contraire de la Plateforme.',
          'Si le compte est restreint pour violation des présentes Conditions, le sort des avantages virtuels suit les règles de la Plateforme et la loi.',
        ],
      },
      {
        title: '8. Confidentialité',
        paragraphs: [
          'Nous accordons de l’importance à la protection des informations personnelles. Voir la Politique de confidentialité.',
        ],
      },
      {
        title: '9. Modification et fin du service',
        items: [
          'Le service peut être interrompu ou retardé pour maintenance, mise à jour, panne ou force majeure. Nous nous efforcerons de le rétablir.',
          'En cas de violation, nous pouvons avertir, limiter des fonctions, supprimer du contenu, suspendre ou résilier le service.',
          'Vous pouvez demander la suppression du compte via les paramètres ou le support. Les informations personnelles sont ensuite traitées selon la Politique de confidentialité.',
        ],
      },
      {
        title: '10. Limitations de responsabilité',
        paragraphs: [
          'Dans la mesure permise par la loi, la Plateforme est fournie « en l’état », sans garantie de disponibilité continue, d’absence d’erreur ou d’adéquation à un usage particulier.',
          'Nous n’assumons pas les pertes dues au contenu utilisateur, aux sorties IA, aux services tiers, aux pannes réseau ou à la force majeure, sauf disposition légale contraire.',
          'Notre responsabilité totale est plafonnée aux frais réellement payés pendant les douze mois précédant le litige (ou 100 RMB si vous n’avez rien payé), sauf disposition légale contraire.',
        ],
      },
      {
        title: '11. Modification des Conditions',
        paragraphs: [
          'Nous pouvons réviser les présentes Conditions et vous en informer par annonce. La poursuite de l’usage vaut acceptation. En cas de désaccord, cessez d’utiliser la Plateforme et supprimez votre compte.',
        ],
      },
      {
        title: '12. Droit applicable et litiges',
        paragraphs: [
          'Les présentes Conditions sont régies par le droit de la Chine continentale.',
          'Les litiges doivent d’abord être réglés à l’amiable ; à défaut, ils peuvent être portés devant un tribunal compétent.',
        ],
      },
      {
        title: '13. Nous contacter',
        paragraphs: [
          `Pour toute question, contactez-nous via ${CONTACT}.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  const privacyDocument = {
    title: 'Politique de confidentialité',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `${SITE_NAME} attache de l’importance à la protection de vos informations personnelles. Nous les traitons de façon licite, loyale, nécessaire et de bonne foi, et prenons des mesures de sécurité raisonnables.`,
      `L’utilisation de ${SITE_NAME} vaut acceptation de la présente Politique. Veuillez la lire avant usage.`,
    ],
    sections: [
      {
        title: '1. Informations collectées',
        subsections: [
          {
            title: '1.1 Informations que vous fournissez',
            items: [
              'Compte : e-mail, codes de vérification, mot de passe (stocké chiffré), surnom, avatar, etc. ;',
              'Vérification de connexion : autorisations tierces (WeChat, etc.) et vérifications lors de la liaison d’un e-mail ;',
              'Création : prompts, médias de référence, données de projet, retours ;',
              'Transactions : commandes, recharges et consommations, informations de facture si vous en demandez une ;',
              'Support : coordonnées et description du problème lorsque vous nous contactez.',
            ],
          },
          {
            title: '1.2 Informations collectées automatiquement',
            items: [
              'Appareil et journaux : adresse IP, type de navigateur, système, heure d’accès, pages visitées, journaux de plantage ;',
              'Cookies et similaires : maintien de la session, thème, statistiques ;',
              'Usage : clics, types de tâches de génération, pour améliorer le produit et la sécurité.',
            ],
          },
        ],
      },
      {
        title: '2. Utilisation des informations',
        items: [
          'Fournir et améliorer les fonctions de compte, de génération et de stockage ;',
          'Vérification d’identité, sécurité et détection d’anomalies ;',
          'Traitement des commandes, de la facturation et du support ;',
          'Envoi d’avis de service, d’alertes de sécurité et d’informations produit que vous acceptez de recevoir ;',
          'Analyses anonymisées pour améliorer l’expérience ;',
          'Respect de la loi et coopération aux enquêtes légales des autorités compétentes.',
        ],
      },
      {
        title: '3. Partage et divulgation',
        paragraphs: [
          'Nous ne vendons pas vos informations personnelles. Nous ne les partageons ou divulguons que dans les cas suivants :',
        ],
        items: [
          'Avec votre consentement clair ;',
          'Avec des partenaires nécessaires (cloud, paiement, e-mail, calcul IA), uniquement aux fins de la présente Politique ;',
          'En cas de fusion ou d’acquisition, le successeur reste lié par la présente Politique ;',
          'Pour satisfaire une obligation légale ou protéger les utilisateurs ou la sécurité publique ;',
          'Données anonymisées ne permettant pas d’identifier une personne, à des fins statistiques.',
        ],
      },
      {
        title: '4. Cookies et technologies similaires',
        paragraphs: [
          'Nous utilisons des cookies, le stockage local, etc. pour la session et le thème. Vous pouvez les refuser ou les effacer, mais certaines fonctions peuvent cesser de fonctionner.',
        ],
      },
      {
        title: '5. Conservation et sécurité',
        items: [
          'Les informations personnelles sont stockées en Chine continentale. Tout transfert transfrontalier obtiendra le consentement ou suivra les procédures légales.',
          'Nous les conservons seulement le temps nécessaire aux finalités indiquées, sauf obligation légale contraire.',
          'Nous utilisons le chiffrement en transit, le contrôle d’accès, etc. Conservez vos identifiants en sécurité.',
          'En cas d’incident de sécurité, nous informerons conformément à la loi et prendrons des mesures correctives.',
        ],
      },
      {
        title: '6. Vos droits',
        paragraphs: [
          'Dans les limites du droit applicable, vous pouvez consulter, copier, corriger, supprimer, clôturer le compte ou retirer votre consentement via les paramètres ou par e-mail.',
          `Contactez-nous via ${CONTACT}. Après vérification d’identité, nous répondrons dans un délai raisonnable.`,
        ],
      },
      {
        title: '7. Mineurs',
        paragraphs: [
          `${SITE_NAME} s’adresse principalement aux adultes. Les mineurs doivent l’utiliser sous la guidance d’un tuteur.`,
          'Si nous apprenons avoir collecté des informations d’un mineur sans consentement du tuteur, nous les supprimerons rapidement.',
        ],
      },
      {
        title: '8. Mises à jour',
        paragraphs: [
          'Nous pouvons mettre à jour la présente Politique. Les changements importants seront indiqués sur le site. La poursuite de l’usage vaut acceptation.',
        ],
      },
      {
        title: '9. Nous contacter',
        paragraphs: [
          `Pour les questions de confidentialité, contactez-nous via ${CONTACT}.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  const aiGuidelinesDocument = {
    title: 'Règles d’usage des fonctions IA',
    updatedAt: LEGAL_UPDATED_AT,
    intro: [
      `${SITE_NAME} propose la génération et l’édition par IA de textes, images, vidéos et audios. Lisez et respectez les présentes Règles avant usage.`,
      'Ces Règles complètent les Conditions d’utilisation. Une violation peut entraîner la suppression de contenu, des limites de fonctions ou un bannissement du compte.',
    ],
    sections: [
      {
        title: '1. Champ d’application',
        paragraphs: [
          `Elles s’appliquent à toutes les fonctions IA de ${SITE_NAME}, y compris texte vers vidéo, image vers vidéo, génération d’images, de texte, traitement audio, workflows sur le canevas et création par Agent.`,
          'L’usage via le web ou d’autres modes d’accès est couvert.',
        ],
      },
      {
        title: '2. Principes',
        items: [
          'Rester licite et respecter les lois applicables ;',
          'Ne pas générer de fausses informations, rumeurs ou contenus trompeurs pour le public ;',
          'Ne pas porter atteinte à la propriété intellectuelle, au droit à l’image, à la vie privée ou à la réputation d’autrui ;',
          'Ne pas générer de contenus mettant en danger les personnes, incitant à la violence, à la haine ou nuisant aux mineurs ;',
          'Lors de la publication de contenu IA, le marquer de façon visible conformément à la loi.',
        ],
      },
      {
        title: '3. Usages interdits',
        paragraphs: ['Il est interdit d’utiliser les fonctions IA notamment pour :'],
        items: [
          'Créer ou diffuser des informations illégales obscènes, pornographiques, liées aux jeux d’argent, aux drogues ou au terrorisme ;',
          'Usurper la voix, l’image ou l’identité d’autrui pour frauder, harceler ou diffamer ;',
          'Générer du contenu portant atteinte aux marques, droits d’auteur, brevets ou secrets d’affaires ;',
          'Utiliser sans autorisation des personnages, films, musiques ou marques protégés ;',
          'Diffuser des conseils médicaux ou financiers non vérifiés, ou troubler l’ordre public ;',
          'Contourner les politiques de sécurité, ou générer en masse du spam, de la publicité ou des codes malveillants ;',
          'Revendre sans autorisation les capacités de la Plateforme ou entraîner des modèles concurrents (sauf accord écrit).',
        ],
      },
      {
        title: '4. Médias et droits',
        items: [
          'Les médias de référence téléversés doivent être vos œuvres, licenciés ou autrement licites ;',
          'L’usage du visage, de la voix ou d’autres traits identifiants d’autrui nécessite une autorisation, sauf exception légale ;',
          'Ne pas téléverser de données personnelles sensibles, de secrets d’État ou de contenus privés non autorisés ;',
          'Vous devez vous assurer que prompts, médias et résultats ne violent pas de conditions tierces ni les règles de la Plateforme.',
        ],
      },
      {
        title: '5. Usage du contenu généré',
        items: [
          'Le contenu IA est fourni à titre indicatif et ne représente pas le point de vue de la Plateforme ;',
          'Sur les réseaux, publicités, actualités, etc., ajoutez une mention du type « généré par IA » ;',
          'Ne pas faire passer le contenu IA pour une prise de vue réelle ou une création humaine originale ;',
          'Avant un usage public, judiciaire ou médical important, faites-le relire par une personne et consultez des professionnels.',
        ],
      },
      {
        title: '6. Contrôle',
        paragraphs: [
          'Nous pouvons examiner les entrées et sorties par des contrôles automatiques et des contrôles humains. Nous pouvons refuser de générer, stocker ou afficher un contenu suspect.',
          'En cas de plainte ou de demande d’une autorité, nous pourrons supprimer, bloquer ou restreindre des comptes conformément à la loi.',
        ],
      },
      {
        title: '7. Responsabilité',
        paragraphs: [
          'Vous assumez la responsabilité légale du contenu et des conséquences liés à votre usage des fonctions IA. En cas de réclamation de tiers ou de préjudice pour la Plateforme dû à une violation, vous en répondez.',
          'La Plateforme ne garantit ni la licéité ni l’exactitude des sorties IA. Évaluez le risque avant publication ou usage.',
        ],
      },
      {
        title: '8. Mises à jour',
        paragraphs: [
          'Nous pouvons mettre à jour les présentes Règles et les publier sur le site. Consultez régulièrement la dernière version.',
        ],
      },
      {
        title: '9. Nous contacter',
        paragraphs: [
          `Pour une question sur ces Règles ou une plainte pour atteinte aux droits, contactez-nous via ${CONTACT}, en indiquant vos coordonnées, un lien vers le contenu et une explication.`,
        ],
      },
    ] satisfies LegalSection[],
  }

  return { termsDocument, privacyDocument, aiGuidelinesDocument }
}
