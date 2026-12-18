import type { OutboxDeadLetter } from '@nestjs/outbox';
import { runDeadLetterCommand } from '../../../src/scripts/outbox-dead-letters.ts';

function setup(letters: Partial<OutboxDeadLetter>[] = []) {
  const deadLetters = {
    list: jest.fn().mockResolvedValue(letters),
    requeue: jest.fn().mockResolvedValue(2),
    purge: jest.fn().mockResolvedValue(1),
  };
  const lines: string[] = [];
  const run = (...args: string[]) => runDeadLetterCommand(args, deadLetters, (l) => lines.push(l));
  return { deadLetters, lines, run };
}

describe('runDeadLetterCommand', () => {
  it('lists dead letters with the reason they failed', async () => {
    const { deadLetters, lines, run } = setup([
      { id: 'm1', topic: 'track.completed', key: 't1', reason: 'exhausted', failedAt: 0, attempts: 20, lastError: 'bot was blocked' },
    ]);

    expect(await run('list', '--topic', 'track.completed')).toBe(0);

    expect(deadLetters.list).toHaveBeenCalledWith({ topic: 'track.completed', limit: 500 });
    expect(lines[0]).toContain('m1');
    expect(lines[0]).toContain('bot was blocked');
    expect(lines.at(-1)).toBe('1 dead letter(s)');
  });

  it('requeues the given ids', async () => {
    const { deadLetters, lines, run } = setup();

    expect(await run('requeue', 'm1', 'm2')).toBe(0);

    expect(deadLetters.requeue).toHaveBeenCalledWith(['m1', 'm2']);
    expect(lines).toEqual(['requeued 2']);
  });

  it('requeues everything with --all', async () => {
    const { deadLetters, run } = setup();

    await run('requeue', '--all');

    expect(deadLetters.requeue).toHaveBeenCalledWith({ all: true });
  });

  it('purges only the given ids', async () => {
    const { deadLetters, lines, run } = setup();

    expect(await run('purge', 'm1')).toBe(0);

    expect(deadLetters.purge).toHaveBeenCalledWith(['m1']);
    expect(lines).toEqual(['purged 1']);
  });

  it.each([[[]], [['purge']], [['purge', '--all']], [['requeue']], [['drop', 'm1']]])(
    'refuses %j without touching anything',
    async (args) => {
      const { deadLetters, lines, run } = setup();

      expect(await run(...args)).toBe(1);

      expect(deadLetters.requeue).not.toHaveBeenCalled();
      expect(deadLetters.purge).not.toHaveBeenCalled();
      expect(lines[0]).toMatch(/^Usage:/);
    },
  );
});
