import { describe, expect, it } from 'vitest';
import { replaceWordWithEntity } from '../../../../../src/messageComposer/middleware/textComposer/textMiddlewareUtils';

describe('replaceWordWithEntity', () => {
  it.each([
    { caretPosition: 3, expected: '🙂 world', text: ':) world' },
    { caretPosition: 2, expected: '🙂!', text: ':)!' },
    { caretPosition: 5, expected: 'hi 🙂', text: 'hi :)' },
  ])(
    'replaces the word before the caret in "$text" and keeps the text after it',
    async ({ caretPosition, expected, text }) => {
      const result = await replaceWordWithEntity({
        caretPosition,
        getEntityString: (word) => (word === ':)' ? '🙂' : null),
        text,
      });

      expect(result).toBe(expected);
    },
  );
});
