import { createFileRoute } from '@tanstack/react-router'
import { LandingRahmen } from '#/components/landing/rahmen'
import { AbschlussCta, Ablauf, Gewerke, Hero, Module, PreisTeaser, Statement } from '#/components/landing/sektionen'
import { TARIF } from '#/features/einstellungen/preise'

const TITEL = 'Polier – Software fürs Handwerk. Von der Anfrage bis zur Rechnung | BidCraft'
const BESCHREIBUNG =
  'Anfragen, Angebote, Plantafel, Baustelle und Rechnung in einem System. Für SHK, Elektro, Maler und Trockenbau. 30 Tage kostenlos testen, ohne Zahlungsmittel.'

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: TITEL },
      { name: 'description', content: BESCHREIBUNG },
      { property: 'og:title', content: TITEL },
      { property: 'og:description', content: BESCHREIBUNG },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: 'de_DE' },
    ],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: 'Polier',
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web',
          description: BESCHREIBUNG,
          offers: { '@type': 'Offer', price: (TARIF.planMonat / 100).toFixed(2), priceCurrency: 'EUR' },
          publisher: { '@type': 'Organization', name: 'BidCraft', url: 'https://bidcraft.de' },
        }),
      },
    ],
  }),
  component: Startseite,
})

function Startseite() {
  return (
    <LandingRahmen>
      <Hero />
      <Statement />
      <Module />
      <Ablauf />
      <Gewerke />
      <PreisTeaser />
      <AbschlussCta />
    </LandingRahmen>
  )
}
