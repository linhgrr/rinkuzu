import { Link } from '@/i18n/navigation';
import { ROUTES } from '@/shared/constants/routes';

interface LearnMoreProps {
  locale: string;
}

const vietnamesePosts = [
  {
    slug: 'tao-quiz-tu-pdf',
    title: 'Tạo quiz từ PDF: 4 bước biến giáo trình thành đề trắc nghiệm',
  },
  {
    slug: 'tao-cau-hoi-trac-nghiem-tu-word-powerpoint',
    title: 'Tạo câu hỏi trắc nghiệm từ file Word, PowerPoint bằng AI',
  },
] as const;

const englishPosts = [
  {
    slug: 'pdf-to-quiz',
    title: 'PDF to Quiz: How to Turn Your Lecture Notes Into a Practice Test',
  },
  {
    slug: 'study-for-multiple-choice-exams',
    title: 'How to Study for Multiple Choice Exams: 7 Proven Steps',
  },
] as const;

export default function LearnMore({ locale }: LearnMoreProps) {
  const isVi = locale === 'vi';
  const posts = isVi ? vietnamesePosts : englishPosts;
  const pages = [
    { href: '/faq', label: isVi ? 'Câu hỏi thường gặp' : 'FAQ' },
    { href: '/blog', label: 'Blog' },
    { href: ROUTES.PREMIUM_QUIZZES, label: isVi ? 'Quiz premium' : 'Premium quizzes' },
  ];

  return (
    <nav
      aria-labelledby="landing-learn-more"
      className="mx-auto flex w-full max-w-[1100px] flex-col gap-8 py-12 md:py-16"
    >
      <h2
        id="landing-learn-more"
        className="font-unbounded text-2xl font-bold text-white md:text-[32px]"
      >
        {isVi ? 'Tìm hiểu thêm' : 'Learn more'}
      </h2>
      <ul className="grid gap-4 md:grid-cols-2">
        {posts.map((post) => (
          <li key={post.slug}>
            <Link
              href={`/blog/${post.slug}`}
              className="block h-full rounded-2xl border border-white/10 bg-white/5 p-6 transition-colors hover:border-[#ff541b] hover:bg-white/10"
            >
              <span className="text-xs font-semibold uppercase tracking-widest text-[#ff541b]">
                {isVi ? 'Từ blog' : 'From the blog'}
              </span>
              <span className="mt-2 block text-lg font-semibold leading-snug text-white">
                {post.title}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-3">
        {pages.map((page) => (
          <li key={page.href}>
            <Link
              href={page.href}
              className="inline-flex rounded-full border border-white/20 px-5 py-2 text-sm font-semibold text-white transition-colors hover:border-[#ff541b] hover:text-[#ff541b]"
            >
              {page.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
