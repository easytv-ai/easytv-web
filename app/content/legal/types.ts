export interface LegalSection {
  title: string
  paragraphs?: string[]
  items?: string[]
  subsections?: {
    title: string
    paragraphs?: string[]
    items?: string[]
  }[]
}

export interface LegalDocument {
  title: string
  updatedAt: string
  intro: string[]
  sections: LegalSection[]
}

export interface LegalDocuments {
  termsDocument: LegalDocument
  privacyDocument: LegalDocument
  aiGuidelinesDocument: LegalDocument
}

export type LegalBuilder = (contactEmail: string, siteName?: string) => LegalDocuments
