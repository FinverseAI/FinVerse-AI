import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProfileService } from './profile.service';

// Audit P0 (14 Dec 2026): account deletion existed in the settings UI
// but had no endpoint. Deleting the User row cascades to every owned
// row; a positive wallet balance blocks it.
describe('ProfileService.deleteAccount', () => {
  function setup(balanceMinor: number | null) {
    const prisma = {
      walletLedger: {
        aggregate: jest
          .fn()
          .mockResolvedValue({ _sum: { amount_minor: balanceMinor } }),
      },
      user: { delete: jest.fn().mockResolvedValue({}) },
    };
    const service = new ProfileService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  it('deletes the user row (cascading everything) when the wallet is empty', async () => {
    const { prisma, service } = setup(null);
    await expect(service.deleteAccount('user-1')).resolves.toEqual({
      deleted: true,
    });
    expect(prisma.walletLedger.aggregate).toHaveBeenCalledWith({
      where: { user_id: 'user-1' },
      _sum: { amount_minor: true },
    });
    expect(prisma.user.delete).toHaveBeenCalledWith({
      where: { id: 'user-1' },
    });
  });

  it('also deletes when the ledger nets to exactly zero', async () => {
    const { prisma, service } = setup(0);
    await service.deleteAccount('user-1');
    expect(prisma.user.delete).toHaveBeenCalledTimes(1);
  });

  it('refuses while the wallet holds money, and deletes nothing', async () => {
    const { prisma, service } = setup(12_550);
    await expect(service.deleteAccount('user-1')).rejects.toThrow(
      ConflictException,
    );
    await expect(service.deleteAccount('user-1')).rejects.toThrow(/₹125\.50/);
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });
});
