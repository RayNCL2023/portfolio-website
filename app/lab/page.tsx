import type { Metadata } from "next";
import { profile } from "@/data/site.config";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import LabShell from "@/components/lab/LabShell";
import HeroLiquid from "@/components/lab/HeroLiquid";
import StatementClip from "@/components/lab/StatementClip";
import AboutParticles from "@/components/lab/AboutParticles";
import SkillsFlythrough from "@/components/lab/SkillsFlythrough";
import ProjectsGenie from "@/components/lab/ProjectsGenie";
import CapturesCylinder from "@/components/lab/CapturesCylinder";
import HackathonBuild from "@/components/lab/HackathonBuild";
import TunnelWarp from "@/components/lab/TunnelWarp";
import ContactMomentum from "@/components/lab/ContactMomentum";
import Contact from "@/components/Contact";
import FxHud from "@/components/lab/FxHud";
import "./lab.scss";

export const metadata: Metadata = {
  title: `${profile.name} — Lab edition`,
  description: profile.tagline,
  // Same content as the homepage, so search engines should keep "/".
  alternates: { canonical: "/" },
  robots: { index: false, follow: true },
};

export default async function () {
  return (
    <LabShell>
      <div className="lab-root flex flex-1 flex-col">
        <Nav />
        <main className="flex-1">
          <HeroLiquid />
          <StatementClip />
          <AboutParticles />
          <SkillsFlythrough />
          <ProjectsGenie />
          <CapturesCylinder />
          <HackathonBuild />
          <TunnelWarp />
          <ContactMomentum />
          <Contact />
        </main>
        <Footer />
        <FxHud />
      </div>
    </LabShell>
  );
}
