import Portfolio from "@/components/portfolio";
import { resume } from "@/data/resume";
export default function Home() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: resume.name,
    jobTitle: resume.role,
    email: `mailto:${resume.email}`,
    telephone: resume.phone,
    address: { "@type": "PostalAddress", addressLocality: "Mumbai", addressCountry: "IN" },
    alumniOf: { "@type": "CollegeOrUniversity", name: resume.education[0].school },
    knowsAbout: resume.skills.flatMap((g) => g.items),
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Portfolio />
    </>
  );
}
