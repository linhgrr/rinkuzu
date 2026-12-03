/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuizQuestionCard } from '@/features/quiz/components/player/QuizQuestionCard';

const question = {
  id: 'question-1',
  question: 'What is 2 + 2?',
  options: ['3', '4', '5'],
  type: 'single' as const,
};

describe('QuizQuestionCard', () => {
  it('shares answer selection and navigation presentation across quiz players', () => {
    const onSelectAnswer = vi.fn();
    const onNext = vi.fn();

    render(
      <QuizQuestionCard
        question={question}
        questionIndex={0}
        questionCount={2}
        answer={1}
        onSelectAnswer={onSelectAnswer}
        onPrevious={vi.fn()}
        onNext={onNext}
        onSubmit={vi.fn()}
        t={(key) => key}
      />,
    );

    expect(screen.getByRole('radio', { name: '4' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'previous' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: 'next' }));

    expect(onSelectAnswer).toHaveBeenCalledWith(2);
    expect(onNext).toHaveBeenCalledOnce();
  });

  it('names multiple-choice controls from the full rendered answer and localized image alternative', () => {
    const onSelectAnswer = vi.fn();
    const longAnswer = 'Ti thể chuyển năng lượng từ chất dinh dưỡng thành ATP để tế bào sử dụng.';
    render(
      <QuizQuestionCard
        question={{
          ...question,
          type: 'multiple',
          options: [`**${longAnswer}**`, 'Lục lạp'],
          optionImages: ['', '/diagram.png'],
        }}
        questionIndex={0}
        questionCount={1}
        answer={[0]}
        onSelectAnswer={onSelectAnswer}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onSubmit={vi.fn()}
        t={(key, values) =>
          key === 'optionImageAlt' ? `Hình ảnh cho đáp án ${values?.['option']}` : key
        }
      />,
    );

    expect(screen.getByRole('checkbox', { name: longAnswer })).toBeChecked();
    const imageChoice = screen.getByRole('checkbox', { name: 'Lục lạp Hình ảnh cho đáp án B' });
    expect(imageChoice).not.toBeChecked();
    fireEvent.click(imageChoice);
    expect(onSelectAnswer).toHaveBeenCalledWith(1);
  });

  it('only reserves a minimum button and counter width from sm up, so the 375 px nav row cannot overflow', () => {
    render(
      <QuizQuestionCard
        question={question}
        questionIndex={0}
        questionCount={2}
        answer={null}
        onSelectAnswer={vi.fn()}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        onSubmit={vi.fn()}
        t={(key) => key}
      />,
    );

    const next = screen.getByRole('button', { name: 'next' });
    expect(next).toHaveClass('sm:min-w-32');
    expect(next.className).not.toMatch(/(^|\s)min-w-/);
    const counter = screen.getByText(/^1\s*\//);
    expect(counter).toHaveClass('sm:min-w-16');
    expect(counter.className).not.toMatch(/(^|\s)min-w-/);
  });
});
