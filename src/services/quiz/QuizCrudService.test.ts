import { beforeEach, describe, expect, it, vi, type Mocked } from 'vitest';
import type { Quiz } from '@/entities/Quiz';
import type { IFolderRepository } from '@/interfaces/repositories/IFolderRepository';
import type { IQuizRepository } from '@/interfaces/repositories/IQuizRepository';
import { QuizCreationError } from '@/lib/quiz/errors';
import { revalidateQuizPages } from '@/lib/cache/quiz-page-cache';
import { QuizCrudService } from '@/services/quiz/QuizCrudService';

vi.mock('@/lib/cache/quiz-page-cache', () => ({ revalidateQuizPages: vi.fn() }));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));

const authorId = '507f191e810c19729de860eb';
const otherUserId = '507f191e810c19729de860ec';
const quizId = '507f191e810c19729de860ea';

const quizSummary: Quiz = {
  id: quizId,
  title: 'Algebra Basics',
  description: 'Linear equations',
  slug: 'algebra-basics',
  author: {
    id: authorId,
    email: 'teacher@example.com',
    displayName: 'Math Teacher',
  },
  questions: [],
  questionCount: 12,
  visibility: 'public',
  createdAt: new Date('2026-07-01T00:00:00Z'),
  updatedAt: new Date('2026-07-01T01:00:00Z'),
};

const createRequest = {
  title: 'Algebra Basics',
  folderId: null as string | null,
  questions: [
    {
      question: '2 + 2?',
      options: ['3', '4'],
      type: 'single' as const,
      correctIndex: 1,
    },
    {
      question: 'Pick primes',
      options: ['2', '3', '4'],
      type: 'multiple' as const,
      correctIndexes: [0, 1],
    },
  ],
  submitToPremium: false,
};

function createQuizEntity(overrides: Partial<Quiz> = {}): Quiz {
  return {
    id: quizId,
    title: 'Algebra Basics',
    slug: 'algebra-basics',
    author: authorId,
    questions: [
      {
        id: 'q1',
        question: '2 + 2?',
        options: ['3', '4'],
        type: 'single',
        correctIndex: 1,
      },
    ],
    visibility: 'public',
    createdAt: new Date('2026-07-01T00:00:00Z'),
    updatedAt: new Date('2026-07-01T00:00:00Z'),
    ...overrides,
  };
}

function createQuizRepository(overrides: Partial<IQuizRepository> = {}): Mocked<IQuizRepository> {
  return {
    findById: vi.fn(),
    findAccessById: vi.fn(),
    findBySlug: vi.fn(),
    findSummaryBySlug: vi.fn(),
    findMetadataBySlug: vi.fn(),
    findNonIndexableOwnerCandidates: vi.fn(),
    findPublicSitemapEntries: vi.fn(),
    findIdBySlug: vi.fn(),
    findCanonicalSlugByAlias: vi.fn(),
    findBySourceDraftId: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findAll: vi.fn(),
    findForPlay: vi.fn(),
    findUserQuizzes: vi.fn(),
    findPublicByAuthor: vi.fn(),
    count: vi.fn(),
    countByCreatedAtBuckets: vi.fn(),
    findTopCreators: vi.fn(),
    ...overrides,
  } as Mocked<IQuizRepository>;
}

function createFolderRepository(
  overrides: Partial<IFolderRepository> = {},
): Mocked<IFolderRepository> {
  return {
    listOverviewByOwner: vi.fn(),
    create: vi.fn(),
    findOwnedById: vi.fn(),
    existsOwnedById: vi.fn(),
    rename: vi.fn(),
    deleteOwned: vi.fn(),
    findQuizAccess: vi.fn(),
    saveQuizPlacement: vi.fn(),
    ...overrides,
  } as Mocked<IFolderRepository>;
}

describe('QuizCrudService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('metadata reads', () => {
    it('uses the compact metadata query for quiz metadata', async () => {
      const quizRepository = createQuizRepository({
        findMetadataBySlug: vi.fn().mockResolvedValue({
          quiz: quizSummary,
          owner: { id: authorId, email: 'learner@gmail.com', isTestAccount: false },
        }),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.getQuizMetadataBySlug('algebra-basics')).resolves.toMatchObject({
        id: quizSummary.id,
        title: quizSummary.title,
        questionCount: 12,
        ownerIndexable: true,
      });
      expect(quizRepository.findMetadataBySlug).toHaveBeenCalledWith('algebra-basics');
      expect(quizRepository.findBySlug).not.toHaveBeenCalled();
    });

    // RIN-840: test and company accounts never get their quizzes indexed, and
    // the owner's email never leaves the service.
    it.each([
      { email: 'qa-run@fldubai.com', isTestAccount: false },
      { email: 'fixture@example.com', isTestAccount: false },
      { email: 'learner@gmail.com', isTestAccount: true },
    ])('marks a quiz owned by $email (flag $isTestAccount) not indexable', async (owner) => {
      const quizRepository = createQuizRepository({
        findMetadataBySlug: vi.fn().mockResolvedValue({
          quiz: quizSummary,
          owner: { id: authorId, ...owner },
        }),
      });
      const service = new QuizCrudService(quizRepository);

      const metadata = await service.getQuizMetadataBySlug('algebra-basics');

      expect(metadata?.ownerIndexable).toBe(false);
      expect(JSON.stringify(metadata)).not.toContain(owner.email);
    });

    // RIN-1341: the stored flag and hold reach the page's indexing rule.
    it.each([
      { contentFlags: undefined, indexHold: undefined, flagged: false, held: false },
      {
        contentFlags: { personalData: true, kinds: ['phone'], checkedAt: new Date() },
        indexHold: { reason: 'reported' as const, since: new Date() },
        flagged: true,
        held: true,
      },
      {
        contentFlags: {
          personalData: false,
          kinds: ['phone'],
          checkedAt: new Date(),
          clearedBy: authorId,
          clearedAt: new Date(),
        },
        indexHold: undefined,
        flagged: false,
        held: false,
      },
    ])(
      'reports personalDataFlagged $flagged and indexHold $held',
      async ({ contentFlags, indexHold, flagged, held }) => {
        const quizRepository = createQuizRepository({
          findMetadataBySlug: vi.fn().mockResolvedValue({
            quiz: {
              ...quizSummary,
              ...(contentFlags ? { contentFlags } : {}),
              ...(indexHold ? { indexHold } : {}),
            },
            owner: null,
          }),
        });
        const service = new QuizCrudService(quizRepository);

        const metadata = await service.getQuizMetadataBySlug('algebra-basics');

        expect(metadata).toMatchObject({ personalDataFlagged: flagged, indexHold: held });
        expect(JSON.stringify(metadata)).not.toContain('kinds');
      },
    );

    it('keeps a quiz with an unknown owner indexable', async () => {
      const quizRepository = createQuizRepository({
        findMetadataBySlug: vi.fn().mockResolvedValue({ quiz: quizSummary, owner: null }),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.getQuizMetadataBySlug('algebra-basics')).resolves.toMatchObject({
        ownerIndexable: true,
      });
    });

    // RIN-1241 D14: the content locale comes from the title and the first questions.
    it('detects the content locale from the first question texts', async () => {
      const quizRepository = createQuizRepository({
        findMetadataBySlug: vi.fn().mockResolvedValue({
          quiz: { ...quizSummary, title: 'chuong 1 ktpm' },
          owner: null,
          leadQuestionTexts: ['Kiểm thử phần mềm là gì?'],
        }),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.getQuizMetadataBySlug('chuong-1-ktpm')).resolves.toMatchObject({
        contentLocale: 'vi',
        leadQuestionTexts: ['Kiểm thử phần mềm là gì?'],
      });
    });

    it('returns null when the summary query misses', async () => {
      const quizRepository = createQuizRepository({
        findMetadataBySlug: vi.fn().mockResolvedValue(null),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.getQuizMetadataBySlug('missing')).resolves.toBeNull();
    });
  });

  describe('createQuiz', () => {
    it('creates a public quiz with single and multiple questions', async () => {
      const created = createQuizEntity();
      const quizRepository = createQuizRepository({
        create: vi.fn().mockResolvedValue(created),
      });
      const service = new QuizCrudService(quizRepository);

      const detail = await service.createQuiz(authorId, createRequest);

      expect(detail).toMatchObject({ id: quizId, title: 'Algebra Basics' });
      expect(quizRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Algebra Basics',
          author: authorId,
          folder: null,
          visibility: 'public',
          questions: [
            expect.objectContaining({ type: 'single', correctIndex: 1 }),
            expect.objectContaining({ type: 'multiple', correctIndexes: [0, 1] }),
          ],
        }),
      );
      const payload = vi.mocked(quizRepository.create).mock.calls[0]?.[0];
      expect(payload).not.toHaveProperty('description');
      expect(payload).not.toHaveProperty('pdfUrl');
      expect(payload).not.toHaveProperty('sourceDraftId');
    });

    it('allows every account to create a personal source quiz for Premium review', async () => {
      const quizRepository = createQuizRepository({
        create: vi.fn().mockResolvedValue(createQuizEntity({ visibility: 'personal' })),
      });
      const service = new QuizCrudService(quizRepository);

      await service.createQuiz(authorId, { ...createRequest, submitToPremium: true });
      expect(quizRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ visibility: 'personal' }),
      );
    });

    it('rejects folder ownership failures and accepts owned folders', async () => {
      const folderRepository = createFolderRepository({
        existsOwnedById: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
      });
      const quizRepository = createQuizRepository({
        create: vi.fn().mockResolvedValue(createQuizEntity({ folder: 'folder-1' })),
      });
      const service = new QuizCrudService(quizRepository, folderRepository);

      await expect(
        service.createQuiz(authorId, { ...createRequest, folderId: 'folder-1' }),
      ).rejects.toBeInstanceOf(QuizCreationError);
      expect(quizRepository.create).not.toHaveBeenCalled();

      await service.createQuiz(authorId, { ...createRequest, folderId: 'folder-1' });
      expect(quizRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ folder: 'folder-1' }),
      );
    });

    it('retries slug collisions and fails closed after exhausting attempts', async () => {
      const slugConflict = { code: 11000, keyPattern: { slug: 1 } };
      const quizRepository = createQuizRepository({
        create: vi
          .fn()
          .mockRejectedValueOnce(slugConflict)
          .mockResolvedValueOnce(createQuizEntity({ slug: 'algebra-basics-1' })),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.createQuiz(authorId, createRequest)).resolves.toMatchObject({
        slug: 'algebra-basics-1',
      });
      expect(quizRepository.create).toHaveBeenCalledTimes(2);

      const alwaysConflict = createQuizRepository({
        create: vi.fn().mockRejectedValue(slugConflict),
      });
      await expect(
        new QuizCrudService(alwaysConflict).createQuiz(authorId, createRequest),
      ).rejects.toMatchObject({ code: 'slug_conflict' });
      expect(alwaysConflict.create).toHaveBeenCalledTimes(20);
    });

    it('rethrows non-slug duplicate errors without retrying', async () => {
      const otherConflict = { code: 11000, keyPattern: { sourceDraftId: 1 } };
      const quizRepository = createQuizRepository({
        create: vi.fn().mockRejectedValue(otherConflict),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.createQuiz(authorId, createRequest)).rejects.toEqual(otherConflict);
      expect(quizRepository.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('createQuizFromDraft', () => {
    it('returns the existing quiz owned by the same user without recreating', async () => {
      const existing = createQuizEntity({ sourceDraftId: 'draft-1' });
      const quizRepository = createQuizRepository({
        findBySourceDraftId: vi.fn().mockResolvedValue(existing),
        create: vi.fn(),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(
        service.createQuizFromDraft(authorId, 'draft-1', createRequest),
      ).resolves.toMatchObject({ id: quizId });
      expect(quizRepository.create).not.toHaveBeenCalled();
    });

    it('rejects drafts owned by another user', async () => {
      const existing = createQuizEntity({ author: otherUserId, sourceDraftId: 'draft-1' });
      const quizRepository = createQuizRepository({
        findBySourceDraftId: vi.fn().mockResolvedValue(existing),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(
        service.createQuizFromDraft(authorId, 'draft-1', createRequest),
      ).rejects.toMatchObject({ code: 'invalid_draft' });
    });

    it('recovers concurrent draft creation via duplicate-key race', async () => {
      const concurrent = createQuizEntity({ sourceDraftId: 'draft-2' });
      const quizRepository = createQuizRepository({
        findBySourceDraftId: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(concurrent),
        create: vi.fn().mockRejectedValue({ code: 11000, keyPattern: { sourceDraftId: 1 } }),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(
        service.createQuizFromDraft(authorId, 'draft-2', createRequest),
      ).resolves.toMatchObject({ id: quizId });
    });

    it('rethrows when concurrent recovery finds no owned quiz', async () => {
      const conflict = { code: 11000, keyPattern: { sourceDraftId: 1 } };
      const quizRepository = createQuizRepository({
        findBySourceDraftId: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue(conflict),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.createQuizFromDraft(authorId, 'draft-3', createRequest)).rejects.toEqual(
        conflict,
      );
    });
  });

  describe('getQuizById', () => {
    it('returns full detail for author and admin only; denies non-authors without answer keys', async () => {
      const publicQuiz = createQuizEntity({ visibility: 'public' });
      const personalQuiz = createQuizEntity({ visibility: 'personal' });
      const quizRepository = createQuizRepository({
        findById: vi
          .fn()
          // author success
          .mockResolvedValueOnce(publicQuiz)
          // admin success
          .mockResolvedValueOnce(publicQuiz)
          // public non-author denied
          .mockResolvedValueOnce(publicQuiz)
          // premium private non-author denied
          .mockResolvedValueOnce(personalQuiz)
          // missing
          .mockResolvedValueOnce(null)
          // error path
          .mockRejectedValueOnce(new Error('db down')),
      });
      const service = new QuizCrudService(quizRepository);

      const authorResult = await service.getQuizById(quizId, authorId, 'user');
      expect(authorResult).toEqual({
        success: true,
        data: expect.objectContaining({
          id: quizId,
          questions: [expect.objectContaining({ type: 'single', correctIndex: 1 })],
        }),
      });

      const adminResult = await service.getQuizById(quizId, otherUserId, 'admin');
      expect(adminResult).toEqual({
        success: true,
        data: expect.objectContaining({
          id: quizId,
          questions: [expect.objectContaining({ type: 'single', correctIndex: 1 })],
        }),
      });

      const publicNonAuthor = await service.getQuizById(quizId, otherUserId, 'user');
      expect(publicNonAuthor).toMatchObject({
        success: false,
        statusCode: 403,
        error: 'Access denied',
      });
      expect(publicNonAuthor).not.toHaveProperty('data');

      const privatePremiumNonAuthor = await service.getQuizById(quizId, otherUserId, 'user');
      expect(privatePremiumNonAuthor).toMatchObject({
        success: false,
        statusCode: 403,
        error: 'Access denied',
      });
      expect(privatePremiumNonAuthor).not.toHaveProperty('data');

      await expect(service.getQuizById(quizId)).resolves.toMatchObject({
        success: false,
        statusCode: 404,
      });
      await expect(service.getQuizById(quizId)).resolves.toMatchObject({
        success: false,
        statusCode: 500,
        error: 'Internal server error',
      });
    });
  });

  describe('updateQuiz', () => {
    it('denies non-authors and lets authors submit a personal Premium revision', async () => {
      const access = {
        id: quizId,
        author: authorId,
        visibility: 'public',
      };
      const updated = createQuizEntity({ visibility: 'personal', title: 'Renamed' });
      const quizRepository = createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(access)
          .mockResolvedValue(access),
        findById: vi.fn().mockResolvedValue(createQuizEntity()),
        update: vi.fn().mockResolvedValue(updated),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.updateQuiz(quizId, { title: 'X' }, otherUserId)).resolves.toMatchObject({
        success: false,
        statusCode: 404,
      });
      await expect(service.updateQuiz(quizId, { title: 'X' }, otherUserId)).resolves.toMatchObject({
        success: false,
        statusCode: 403,
        error: 'Access denied',
      });

      await expect(
        service.updateQuiz(
          quizId,
          {
            title: 'Renamed',
            description: 'desc',
            submitToPremium: true,
            questions: createRequest.questions,
            pdfUrl: 'https://example.com/q.pdf',
          },
          authorId,
        ),
      ).resolves.toMatchObject({
        success: true,
        data: expect.objectContaining({ title: 'Renamed' }),
      });
      expect(quizRepository.update).toHaveBeenCalledWith(
        quizId,
        expect.objectContaining({
          title: 'Renamed',
          description: 'desc',
          visibility: 'personal',
          pdfUrl: 'https://example.com/q.pdf',
          questions: [
            expect.objectContaining({ type: 'single', correctIndex: 1 }),
            expect.objectContaining({ type: 'multiple', correctIndexes: [0, 1] }),
          ],
        }),
      );
    });

    it('lets admins flip privacy without premium and validates folder ownership', async () => {
      const access = { id: quizId, author: otherUserId, visibility: 'public' };
      const folderRepository = createFolderRepository({
        existsOwnedById: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
      });
      const quizRepository = createQuizRepository({
        findAccessById: vi.fn().mockResolvedValue(access),
        update: vi.fn().mockResolvedValue(createQuizEntity({ folder: 'folder-9' })),
      });
      const service = new QuizCrudService(quizRepository, folderRepository);

      await expect(
        service.updateQuiz(quizId, { submitToPremium: true }, authorId, 'admin'),
      ).resolves.toMatchObject({ success: true });

      await expect(
        service.updateQuiz(quizId, { folder: 'folder-9' }, authorId, 'admin'),
      ).resolves.toMatchObject({
        success: false,
        statusCode: 400,
        error: 'Invalid folder selected',
      });

      await expect(
        service.updateQuiz(quizId, { folder: 'folder-9' }, authorId, 'admin'),
      ).resolves.toMatchObject({ success: true });
    });

    it('unticking Premium withdraws open submissions, then saves the quiz public (RIN-1346)', async () => {
      const access = { id: quizId, author: authorId, visibility: 'personal' };
      const update = vi.fn().mockResolvedValue(createQuizEntity({ visibility: 'public' }));
      const quizRepository = createQuizRepository({
        findAccessById: vi.fn().mockResolvedValue(access),
        findById: vi.fn().mockResolvedValue(createQuizEntity({ visibility: 'personal' })),
        update,
      });
      const makeQuizPublicAndWithdrawSubmissions = vi
        .fn()
        .mockResolvedValue({ outcome: 'made_public', withdrawnSubmissions: 1 });
      const service = new QuizCrudService(quizRepository, undefined, {
        makeQuizPublicAndWithdrawSubmissions,
      });

      await expect(
        service.updateQuiz(quizId, { title: 'Renamed', submitToPremium: false }, authorId),
      ).resolves.toMatchObject({ success: true });
      expect(makeQuizPublicAndWithdrawSubmissions).toHaveBeenCalledWith(quizId);
      expect(update).toHaveBeenCalledWith(
        quizId,
        expect.objectContaining({ title: 'Renamed', visibility: 'public' }),
      );
      expect(makeQuizPublicAndWithdrawSubmissions.mock.invocationCallOrder[0]).toBeLessThan(
        update.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it('refuses the untick with 409 premium_published while the quiz is on sale (RIN-1346)', async () => {
      const update = vi.fn();
      const quizRepository = createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValue({ id: quizId, author: authorId, visibility: 'personal' }),
        findById: vi.fn().mockResolvedValue(createQuizEntity({ visibility: 'personal' })),
        update,
      });
      const service = new QuizCrudService(quizRepository, undefined, {
        makeQuizPublicAndWithdrawSubmissions: vi
          .fn()
          .mockResolvedValue({ outcome: 'premium_published' }),
      });

      await expect(
        service.updateQuiz(quizId, { title: 'Renamed', submitToPremium: false }, authorId),
      ).resolves.toMatchObject({
        success: false,
        statusCode: 409,
        code: 'premium_published',
        error: 'This quiz is on sale in Premium. Ask support to remove it from Premium first.',
      });
      expect(update).not.toHaveBeenCalled();
    });

    it('leaves Premium submissions alone when the edit does not untick Premium', async () => {
      const makeQuizPublicAndWithdrawSubmissions = vi.fn();
      const quizRepository = createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValue({ id: quizId, author: authorId, visibility: 'personal' }),
        update: vi.fn().mockResolvedValue(createQuizEntity({ visibility: 'personal' })),
      });
      const service = new QuizCrudService(quizRepository, undefined, {
        makeQuizPublicAndWithdrawSubmissions,
      });

      await service.updateQuiz(quizId, { submitToPremium: true }, authorId);
      await service.updateQuiz(quizId, { folder: null }, authorId);

      expect(makeQuizPublicAndWithdrawSubmissions).not.toHaveBeenCalled();
    });

    it('fails closed when the Premium withdrawal is not wired', async () => {
      const quizRepository = createQuizRepository({
        findAccessById: vi.fn().mockResolvedValue({ id: quizId, author: authorId }),
      });
      await expect(
        new QuizCrudService(quizRepository).updateQuiz(
          quizId,
          { submitToPremium: false },
          authorId,
        ),
      ).resolves.toMatchObject({ success: false, statusCode: 500 });
    });

    it('returns 404 when update races to a missing quiz and 500 on unexpected errors', async () => {
      const access = { id: quizId, author: authorId, visibility: 'public' };
      const quizRepository = createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValueOnce(access)
          .mockRejectedValueOnce(new Error('boom')),
        update: vi.fn().mockResolvedValue(null),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.updateQuiz(quizId, { title: 'Gone' }, authorId)).resolves.toMatchObject({
        success: false,
        statusCode: 404,
      });
      await expect(service.updateQuiz(quizId, { title: 'Gone' }, authorId)).resolves.toMatchObject({
        success: false,
        statusCode: 500,
        error: 'Failed to update quiz',
      });
    });
  });

  describe('personal-data flags (RIN-1338)', () => {
    // Fake data only.
    const personalQuestion = {
      question: 'Họ và tên: Nguyễn Văn An, MSSV: 20201234. 2 + 2?',
      options: ['3', '4'],
      type: 'single' as const,
      correctIndex: 1,
    };
    const adminId = '507f191e810c19729de860ff';
    const clearedAt = new Date('2026-11-01T00:00:00Z');

    function updateRepository(stored: Quiz) {
      return createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValue({ id: quizId, author: authorId, visibility: 'public' }),
        findById: vi.fn().mockResolvedValue(stored),
        update: vi.fn().mockResolvedValue(stored),
      });
    }

    it('stores the flag on create, kinds only', async () => {
      const quizRepository = createQuizRepository({
        create: vi.fn().mockResolvedValue(createQuizEntity()),
      });
      await new QuizCrudService(quizRepository).createQuiz(authorId, {
        ...createRequest,
        description: 'Liên hệ an@example.com',
        questions: [personalQuestion],
      });

      const contentFlags = vi.mocked(quizRepository.create).mock.calls[0]?.[0].contentFlags;
      expect(contentFlags).toEqual({
        personalData: true,
        kinds: ['email', 'id_number', 'labelled_name'],
        checkedAt: expect.any(Date),
      });
      expect(JSON.stringify(contentFlags)).not.toMatch(/example|20201234|Nguyễn/);
    });

    it('stores an unset flag on a clean draft submit and a set flag on a personal one', async () => {
      const quizRepository = createQuizRepository({
        findBySourceDraftId: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(createQuizEntity()),
      });
      const service = new QuizCrudService(quizRepository);

      await service.createQuizFromDraft(authorId, 'draft-1', createRequest);
      await service.createQuizFromDraft(authorId, 'draft-2', {
        ...createRequest,
        questions: [personalQuestion],
      });

      const calls = vi.mocked(quizRepository.create).mock.calls;
      expect(calls[0]?.[0]).toMatchObject({
        sourceDraftId: 'draft-1',
        contentFlags: { personalData: false, kinds: [], checkedAt: expect.any(Date) },
      });
      expect(calls[1]?.[0]).toMatchObject({
        sourceDraftId: 'draft-2',
        contentFlags: { personalData: true, kinds: ['id_number', 'labelled_name'] },
      });
    });

    it('unflags when an edit removes the data', async () => {
      const quizRepository = updateRepository(
        createQuizEntity({
          contentFlags: { personalData: true, kinds: ['labelled_name'], checkedAt: clearedAt },
        }),
      );

      await expect(
        new QuizCrudService(quizRepository).updateQuiz(
          quizId,
          { questions: createRequest.questions },
          authorId,
        ),
      ).resolves.toMatchObject({ success: true });

      expect(vi.mocked(quizRepository.update).mock.calls[0]?.[1].contentFlags).toEqual({
        personalData: false,
        kinds: [],
        checkedAt: expect.any(Date),
      });
    });

    it('checks a title-only edit against the stored questions', async () => {
      const quizRepository = updateRepository(
        createQuizEntity({
          questions: [{ id: 'q1', ...personalQuestion }],
        }),
      );

      await new QuizCrudService(quizRepository).updateQuiz(
        quizId,
        { title: 'Đề của 0912345678' },
        authorId,
      );

      expect(vi.mocked(quizRepository.update).mock.calls[0]?.[1].contentFlags).toMatchObject({
        personalData: true,
        kinds: ['phone', 'id_number', 'labelled_name'],
      });
    });

    it('keeps an admin clear while no new kind appears, and drops it on a new kind', async () => {
      const cleared = {
        personalData: false,
        kinds: ['id_number', 'labelled_name'],
        checkedAt: clearedAt,
        clearedBy: adminId,
        clearedAt,
      };
      const quizRepository = updateRepository(createQuizEntity({ contentFlags: cleared }));
      const service = new QuizCrudService(quizRepository);

      await service.updateQuiz(quizId, { questions: [personalQuestion] }, authorId);
      await service.updateQuiz(
        quizId,
        { questions: [personalQuestion], description: 'Gửi an@example.com' },
        authorId,
      );

      const calls = vi.mocked(quizRepository.update).mock.calls;
      expect(calls[0]?.[1].contentFlags).toEqual({ ...cleared, checkedAt: expect.any(Date) });
      expect(calls[1]?.[1].contentFlags).toEqual({
        personalData: true,
        kinds: ['email', 'id_number', 'labelled_name'],
        checkedAt: expect.any(Date),
      });
    });

    it('skips the check when an edit leaves the texts alone', async () => {
      const quizRepository = updateRepository(createQuizEntity());

      await new QuizCrudService(quizRepository).updateQuiz(
        quizId,
        { pdfUrl: 'https://example.com/a.pdf' },
        authorId,
      );

      expect(quizRepository.findById).not.toHaveBeenCalled();
      expect(vi.mocked(quizRepository.update).mock.calls[0]?.[1]).not.toHaveProperty(
        'contentFlags',
      );
    });

    it('returns 404 when the quiz disappears before the check', async () => {
      const quizRepository = updateRepository(createQuizEntity());
      quizRepository.findById.mockResolvedValue(null);

      await expect(
        new QuizCrudService(quizRepository).updateQuiz(quizId, { title: 'X' }, authorId),
      ).resolves.toMatchObject({ success: false, statusCode: 404 });
      expect(quizRepository.update).not.toHaveBeenCalled();
    });
  });

  // RIN-2021: the sitemap dates a quiz by its last content edit, so only a
  // title, description or question change moves `contentUpdatedAt`.
  describe('contentUpdatedAt', () => {
    function editableRepository() {
      return createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValue({ id: quizId, author: authorId, visibility: 'public' }),
        findById: vi.fn().mockResolvedValue(createQuizEntity()),
        update: vi.fn().mockResolvedValue(createQuizEntity()),
      });
    }

    it('is set on create, from a save and from a draft', async () => {
      const quizRepository = createQuizRepository({
        findBySourceDraftId: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(createQuizEntity()),
      });
      const service = new QuizCrudService(quizRepository);

      await service.createQuiz(authorId, createRequest);
      await service.createQuizFromDraft(authorId, 'draft-1', createRequest);

      for (const [payload] of vi.mocked(quizRepository.create).mock.calls) {
        expect(payload.contentUpdatedAt).toBeInstanceOf(Date);
      }
      expect(quizRepository.create).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['questions', { questions: createRequest.questions }],
      ['title', { title: 'Renamed' }],
      ['description', { description: 'New description' }],
    ])('moves when an edit changes the %s', async (_field, edit) => {
      const quizRepository = editableRepository();
      const before = Date.now();

      await new QuizCrudService(quizRepository).updateQuiz(quizId, edit, authorId);

      const payload = vi.mocked(quizRepository.update).mock.calls[0]?.[1];
      expect(payload?.contentUpdatedAt).toBeInstanceOf(Date);
      expect(payload?.contentUpdatedAt?.getTime()).toBeGreaterThanOrEqual(before);
    });

    it.each([
      ['a visibility toggle', { submitToPremium: true }],
      ['a folder move', { folder: 'folder-9' }],
      ['a PDF link change', { pdfUrl: 'https://example.com/a.pdf' }],
      // The edit form sends every field on save; unchanged texts are not an edit.
      [
        'a full-form save that only ticks Premium',
        {
          title: ' Algebra Basics ',
          description: '',
          questions: [
            { question: '2 + 2?', options: ['3', '4'], type: 'single' as const, correctIndex: 1 },
          ],
          submitToPremium: true,
        },
      ],
    ])('stays put on %s', async (_change, edit) => {
      const quizRepository = editableRepository();
      const folderRepository = createFolderRepository({
        existsOwnedById: vi.fn().mockResolvedValue(true),
      });

      await new QuizCrudService(quizRepository, folderRepository).updateQuiz(
        quizId,
        edit,
        authorId,
      );

      expect(quizRepository.update).toHaveBeenCalledTimes(1);
      expect(vi.mocked(quizRepository.update).mock.calls[0]?.[1]).not.toHaveProperty(
        'contentUpdatedAt',
      );
    });
  });

  describe('deleteQuiz', () => {
    it('authorizes, deletes, and maps not-found / unexpected failures', async () => {
      const access = { id: quizId, author: authorId, visibility: 'public', slug: 'algebra-basics' };
      const quizRepository = createQuizRepository({
        findAccessById: vi
          .fn()
          .mockResolvedValueOnce(access)
          .mockResolvedValueOnce(access)
          .mockResolvedValueOnce(access)
          .mockRejectedValueOnce(new Error('delete failed')),
        delete: vi
          .fn()
          .mockResolvedValueOnce(true)
          .mockResolvedValueOnce(false)
          .mockRejectedValueOnce(new Error('delete failed')),
      });
      const service = new QuizCrudService(quizRepository);

      await expect(service.deleteQuiz(quizId, authorId)).resolves.toEqual({
        success: true,
        data: { id: quizId, deleted: true },
      });
      await expect(service.deleteQuiz(quizId, authorId)).resolves.toMatchObject({
        success: false,
        statusCode: 404,
      });
      await expect(service.deleteQuiz(quizId, otherUserId)).resolves.toMatchObject({
        success: false,
        statusCode: 403,
      });
      await expect(service.deleteQuiz(quizId, authorId)).resolves.toMatchObject({
        success: false,
        statusCode: 500,
        error: 'Failed to delete quiz',
      });
    });
  });
});

describe('QuizCrudService.updateQuiz IndexNow (RIN-1500)', () => {
  const access = { id: quizId, author: authorId, visibility: 'public' };
  const stored = createQuizEntity({ questionCount: 8 });

  function setup(updated: Quiz) {
    const quizRepository = createQuizRepository({
      findAccessById: vi.fn().mockResolvedValue(access),
      findById: vi.fn().mockResolvedValue(stored),
      update: vi.fn().mockResolvedValue(updated),
    });
    const quizIndexNow = { quizChanged: vi.fn() };
    const premiumWithdrawal = {
      makeQuizPublicAndWithdrawSubmissions: vi.fn().mockResolvedValue({ outcome: 'made_public' }),
    };
    const service = new QuizCrudService(quizRepository, undefined, premiumWithdrawal, quizIndexNow);
    return { service, quizIndexNow };
  }

  const queued = { quizId, slug: stored.slug, cause: 'indexability' };

  it('queues an indexable quiz when its title changes', async () => {
    const { service, quizIndexNow } = setup({ ...stored, title: 'Algebra Basics, revised' });
    await service.updateQuiz(quizId, { title: 'Algebra Basics, revised' }, authorId);
    expect(quizIndexNow.quizChanged).toHaveBeenCalledWith(queued);
  });

  it('queues the quiz when submitting it to Premium hides it', async () => {
    const { service, quizIndexNow } = setup({ ...stored, visibility: 'personal' });
    await service.updateQuiz(quizId, { submitToPremium: true }, authorId);
    expect(quizIndexNow.quizChanged).toHaveBeenCalledWith(queued);
  });

  it('queues nothing for a save that changes nothing search sees', async () => {
    const { service, quizIndexNow } = setup({ ...stored, description: 'New description' });
    await service.updateQuiz(
      quizId,
      { title: stored.title, description: 'New description' },
      authorId,
    );
    await service.updateQuiz(quizId, { pdfUrl: 'https://example.com/fake.pdf' }, authorId);
    expect(quizIndexNow.quizChanged).not.toHaveBeenCalled();
  });

  it('still saves when the notifier throws', async () => {
    const { service, quizIndexNow } = setup({ ...stored, visibility: 'personal' });
    quizIndexNow.quizChanged.mockImplementation(() => {
      throw new Error('fake notifier failure');
    });
    await expect(
      service.updateQuiz(quizId, { submitToPremium: true }, authorId),
    ).resolves.toMatchObject({ success: true });
  });
});

describe('QuizCrudService cached signed-out pages (RIN-1647)', () => {
  const access = { id: quizId, author: authorId, visibility: 'public', slug: 'algebra-basics' };
  const stored = createQuizEntity({ questionCount: 8 });

  beforeEach(() => vi.mocked(revalidateQuizPages).mockClear());

  it('revalidates the quiz page after an edit and after a visibility change', async () => {
    const quizRepository = createQuizRepository({
      findAccessById: vi.fn().mockResolvedValue(access),
      findById: vi.fn().mockResolvedValue(stored),
      update: vi.fn().mockResolvedValue({ ...stored, title: 'Algebra, revised' }),
    });
    const service = new QuizCrudService(quizRepository);

    await service.updateQuiz(quizId, { title: 'Algebra, revised' }, authorId);
    expect(revalidateQuizPages).toHaveBeenCalledWith(['algebra-basics', stored.slug]);

    vi.mocked(revalidateQuizPages).mockClear();
    await service.updateQuiz(quizId, { submitToPremium: true }, authorId);
    expect(revalidateQuizPages).toHaveBeenCalledTimes(1);
  });

  it('revalidates nothing when the edit is refused or finds no quiz', async () => {
    const quizRepository = createQuizRepository({
      findAccessById: vi.fn().mockResolvedValue(access),
      update: vi.fn().mockResolvedValue(null),
    });
    const service = new QuizCrudService(quizRepository);

    await service.updateQuiz(quizId, { pdfUrl: 'https://example.com/fake.pdf' }, authorId);
    await service.updateQuiz(quizId, { pdfUrl: 'https://example.com/fake.pdf' }, otherUserId);

    expect(revalidateQuizPages).not.toHaveBeenCalled();
  });

  it('revalidates the quiz page after a delete, and a created quiz clears a cached miss', async () => {
    const quizRepository = createQuizRepository({
      findAccessById: vi.fn().mockResolvedValue(access),
      delete: vi.fn().mockResolvedValue(true),
      create: vi.fn().mockResolvedValue(stored),
    });
    const service = new QuizCrudService(quizRepository);

    await service.deleteQuiz(quizId, authorId);
    expect(revalidateQuizPages).toHaveBeenLastCalledWith(['algebra-basics']);

    await service.createQuiz(authorId, createRequest);
    expect(revalidateQuizPages).toHaveBeenLastCalledWith([stored.slug]);
  });
});

describe('QuizCrudService create IndexNow (RIN-1500)', () => {
  const indexable = createQuizEntity({ questionCount: 8 });
  const queued = { quizId, slug: indexable.slug, cause: 'indexability' };

  function setup(created: Quiz, overrides: Partial<IQuizRepository> = {}) {
    const quizRepository = createQuizRepository({
      create: vi.fn().mockResolvedValue(created),
      findBySourceDraftId: vi.fn().mockResolvedValue(null),
      ...overrides,
    });
    const quizIndexNow = { quizChanged: vi.fn() };
    const service = new QuizCrudService(quizRepository, undefined, undefined, quizIndexNow);
    return { service, quizIndexNow };
  }

  it('queues a new public quiz with enough questions, from a save or a draft', async () => {
    const { service, quizIndexNow } = setup(indexable);
    await service.createQuiz(authorId, createRequest);
    await service.createQuizFromDraft(authorId, 'draft-1', createRequest);
    expect(quizIndexNow.quizChanged).toHaveBeenCalledTimes(2);
    expect(quizIndexNow.quizChanged).toHaveBeenCalledWith(queued);
  });

  it('queues the slug the quiz was finally stored under', async () => {
    const renamed = { ...indexable, slug: 'algebra-basics-1' };
    const { service, quizIndexNow } = setup(renamed, {
      create: vi
        .fn()
        .mockRejectedValueOnce({ code: 11000, keyPattern: { slug: 1 } })
        .mockResolvedValueOnce(renamed),
    });
    await service.createQuiz(authorId, createRequest);
    expect(quizIndexNow.quizChanged).toHaveBeenCalledExactlyOnceWith({
      ...queued,
      slug: 'algebra-basics-1',
    });
  });

  it('queues nothing for a Premium submission, a thin quiz, a flagged quiz or a draft replay', async () => {
    const premium = setup({ ...indexable, visibility: 'personal' });
    await premium.service.createQuiz(authorId, { ...createRequest, submitToPremium: true });
    const thin = setup(createQuizEntity({ questionCount: 4 }));
    await thin.service.createQuiz(authorId, createRequest);
    const flagged = setup({
      ...indexable,
      contentFlags: {
        personalData: true,
        kinds: ['email'],
        checkedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
    await flagged.service.createQuiz(authorId, createRequest);
    const replay = setup(indexable, {
      findBySourceDraftId: vi.fn().mockResolvedValue(createQuizEntity({ questionCount: 8 })),
    });
    await replay.service.createQuizFromDraft(authorId, 'draft-1', createRequest);

    for (const { quizIndexNow } of [premium, thin, flagged, replay]) {
      expect(quizIndexNow.quizChanged).not.toHaveBeenCalled();
    }
  });

  it('still creates the quiz when the notifier throws', async () => {
    const { service, quizIndexNow } = setup(indexable);
    quizIndexNow.quizChanged.mockImplementation(() => {
      throw new Error('fake notifier failure');
    });
    await expect(service.createQuiz(authorId, createRequest)).resolves.toMatchObject({
      id: quizId,
    });
  });
});
