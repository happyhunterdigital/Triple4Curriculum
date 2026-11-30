import { describe, expect, it } from 'vitest';
import { EFT_BANK_DETAILS, eftDetailsText, eftReference } from '../src/lib/eft';

describe('EFT bank details', () => {
  it('publishes the FNB account from the confirmation letter', () => {
    expect(EFT_BANK_DETAILS.accountHolder).toBe('VESSELS OF GOLD (PTY) LTD');
    expect(EFT_BANK_DETAILS.accountNumber).toBe('6228839130');
    expect(EFT_BANK_DETAILS.branchCode).toBe('250655');
    expect(EFT_BANK_DETAILS.swift).toBe('FIRNZAJJ');
    expect(EFT_BANK_DETAILS.bank).toContain('First National Bank');
  });

  it('builds a short, stable payment reference from the uid', () => {
    expect(eftReference('AbC-1234567890xyz')).toBe('T4C-ABC12345');
    expect(eftReference('')).toBe('T4C-LEARNER');
    expect(eftReference('same-user')).toBe(eftReference('same-user'));
  });

  it('renders copyable remittance instructions with and without a reference', () => {
    const plain = eftDetailsText();
    expect(plain).toContain('Account number: 6228839130');
    expect(plain).not.toContain('Reference:');

    const withRef = eftDetailsText(eftReference('uid-1234'));
    expect(withRef).toContain('Reference: T4C-UID1234');
    expect(withRef.split('\n').length).toBeGreaterThan(plain.split('\n').length);
  });
});
