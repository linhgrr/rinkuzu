import Marquee from 'react-fast-marquee';
import Header from './Header';
import Hero from './Hero';
import Metrics from './Metrics';
import StruggleSection from './StruggleSection';
import HowItWorks from './HowItWorks';
import CoreIntelligence from './CoreIntelligence';
import Testimonials from './Testimonials';
import BottomCta from './BottomCta';
import LearnMore from './LearnMore';
import TextureBackground from './TextureBackground';
import { GuestResumeBanner } from '@/features/quiz/components/guest-resume/GuestResumeBanner';

interface LandingPageProps {
  isAuthenticated?: boolean;
  locale: string;
  starterHref?: string | null;
}

export default function LandingPage({
  isAuthenticated = false,
  locale,
  starterHref = null,
}: LandingPageProps) {
  const isVi = locale === 'vi';
  return (
    <div className="relative w-full overflow-clip bg-[#06090e] min-h-screen text-white font-unbounded">
      <TextureBackground />
      <Header isAuthenticated={isAuthenticated} locale={locale} />
      {isAuthenticated ? null : (
        <GuestResumeBanner
          page="landing"
          tone="dark"
          placement="landing"
          widthClass="max-w-[1920px]"
          mainId="landing-main-content"
        />
      )}

      <main
        id="landing-main-content"
        tabIndex={-1}
        className="relative z-10 mx-auto w-full max-w-[1920px] px-4 sm:px-8 md:px-12 lg:px-[96px]"
      >
        {/* Hero */}
        <section className="relative w-full flex flex-col">
          <Hero isAuthenticated={isAuthenticated} locale={locale} starterHref={starterHref} />
        </section>

        {/* Metrics — overlaps hero */}
        <section className="relative z-20 w-full py-12 md:py-24 xl:-mt-[206px]">
          <Metrics locale={locale} />
        </section>

        {/* Struggle */}
        <section className="relative w-full pt-[80px] md:pt-[154px] pb-[40px] md:pb-[44px] z-20">
          <StruggleSection locale={locale} />
        </section>

        {/* Marquee */}
        <div className="w-[100vw] relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] bg-[#ff541b] mt-[68px] md:mt-[215px] mb-0">
          <Marquee speed={50} autoFill>
            <div className="mr-[72px] flex h-[80px] items-center gap-[72px] whitespace-nowrap font-unbounded text-[20px] font-bold text-white">
              <div className="flex flex-col justify-center relative shrink-0">
                <p>{isVi ? 'HỖ TRỢ BỞI AI' : 'AI POWERED'}</p>
              </div>
              <div className="flex flex-col justify-center relative shrink-0">
                <p>{isVi ? 'LUỒNG HỌC TẬP' : 'STUDY FLOW'}</p>
              </div>
              <div className="flex flex-col justify-center relative shrink-0">
                <p>{isVi ? 'LỘ TRÌNH HỌC' : 'LEARNING PATH'}</p>
              </div>
              <div className="flex flex-col justify-center relative shrink-0">
                <p>{isVi ? 'ĐỒ THỊ KIẾN THỨC' : 'KNOWLEDGE GRAPH'}</p>
              </div>
            </div>
          </Marquee>
        </div>

        {/* How It Works */}
        <section className="relative w-full pt-[120px] md:pt-[232px] pb-0 z-20">
          <HowItWorks locale={locale} />
        </section>

        {/* Core Intelligence */}
        <section className="relative w-full pt-[60px] md:pt-[167px] pb-0 z-20">
          <CoreIntelligence locale={locale} />
        </section>

        {/* Testimonials */}
        <section className="relative w-full pt-[40px] md:pt-[132px] pb-0 z-20">
          <Testimonials locale={locale} />
        </section>

        {/* Learn more — crawlable links to the FAQ, blog and premium quizzes */}
        <section className="relative w-full pt-[40px] md:pt-[92px] pb-0 z-20">
          <LearnMore locale={locale} />
        </section>

        {/* Bottom CTA — full viewport width */}
        <div className="w-[100vw] relative left-1/2 right-1/2 -ml-[50vw] -mr-[50vw] mt-[40px] md:mt-[92px] z-20">
          <BottomCta isAuthenticated={isAuthenticated} locale={locale} starterHref={starterHref} />
        </div>
      </main>
    </div>
  );
}
