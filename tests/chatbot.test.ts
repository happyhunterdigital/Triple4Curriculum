import { describe, expect, it } from 'vitest';
import { emptyMemory, replyTo, type ChatMemory, type ChatReply, type ChatTurn } from '../src/lib/chatbotBrain';

/** Simulates a visitor chatting: history + memory carry over between turns. */
function conversation() {
  const history: ChatTurn[] = [];
  let memory: ChatMemory = emptyMemory();
  return (query: string): ChatReply => {
    const { reply, memory: next } = replyTo(query, history, memory);
    memory = next;
    history.push({ role: 'user', text: query });
    history.push({ role: 'assistant', text: reply.text });
    return reply;
  };
}

describe('chatbot conversation', () => {
  it('answers a fee question for a specific grade', () => {
    const chat = conversation();
    const reply = chat('How much is Grade 5?');
    expect(reply.text).toContain('R3,000');
    expect(reply.text).toContain('R3,500');
    expect(reply.link?.to).toBe('/admissions#fees');
  });

  it('lists every phase when no grade is given', () => {
    const reply = conversation()('What are the fees?');
    for (const label of ['Foundation Phase', 'Intermediate Phase', 'Senior Phase', 'FET Phase']) {
      expect(reply.text).toContain(label);
    }
  });

  it('remembers the phase when the next question is just "how much is it?"', () => {
    const chat = conversation();
    chat('Tell me about FET');
    const reply = chat('how much is it?');
    expect(reply.text).toContain('FET Phase');
    expect(reply.text).toContain('R5,000');
  });

  it('treats a grade named after a fee answer as another fee question', () => {
    const chat = conversation();
    chat('What are the fees?');
    const reply = chat('Grade 2?');
    expect(reply.text).toContain('Foundation Phase');
    expect(reply.text).toContain('R2,000');
  });

  it('reuses the last topic for short follow-ups like "why?"', () => {
    const chat = conversation();
    chat('How many learners per class?');
    const reply = chat('why?');
    expect(reply.text).toContain('16');
  });

  it('keeps the FET fee context across a thanks detour', () => {
    const chat = conversation();
    chat('FET fees');
    chat('thanks');
    const reply = chat('and the fee again?');
    expect(reply.text).toContain('R5,000');
  });

  it('remembers the visitor name across turns', () => {
    const chat = conversation();
    expect(chat('My name is Thandi').text).toContain('Thandi');
    expect(chat('hello').text).toContain('Thandi');
  });

  it('clears the conversation on request', () => {
    const chat = conversation();
    chat('What are the fees?');
    const reply = chat('start over');
    expect(reply.action).toBe('reset');
    expect(reply.text.toLowerCase()).toContain('fresh start');
  });

  it('answers curriculum questions with Cambridge grounding', () => {
    const reply = conversation()('Do you follow Cambridge?');
    expect(reply.text).toContain('Cambridge');
    expect(reply.link?.to).toBe('/curriculum');
  });

  it('answers document questions with the real checklist', () => {
    const reply = conversation()('What documents do I need?');
    expect(reply.text).toContain('birth certificate');
    expect(reply.text).toContain('proof of residence');
  });

  it('helps with login and password reset', () => {
    const reply = conversation()('I forgot my password');
    expect(reply.text).toContain('Forgot password');
    expect(reply.text).toContain('noreply@triple4c.com');
    expect(reply.link?.to).toBe('/login');
  });

  it('gives the real contact details', () => {
    const reply = conversation()('How do I contact you?');
    expect(reply.text).toContain('admissions@triple4c.com');
    expect(reply.text).toContain('+27 (0) 71 000 8159');
  });

  it('mentions the Christmas special code', () => {
    const reply = conversation()('Is there a discount?');
    expect(reply.text).toContain('CHRISTMAS10');
  });

  it('greets the visitor', () => {
    const reply = conversation()('hi');
    expect(reply.text.toLowerCase()).toContain('t4c');
  });

  it('responds to thanks conversationally', () => {
    const reply = conversation()('thanks');
    expect(reply.text.toLowerCase()).toContain('welcome');
  });

  it('is honest when it does not know, and points to a human', () => {
    const reply = conversation()('what is the airspeed velocity of an unladen swallow');
    expect(reply.text.toLowerCase()).toContain("couldn't match");
    expect(reply.text).toContain('admissions@triple4c.com');
    expect(reply.suggestions?.length).toBeGreaterThan(0);
  });
});
