import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: jest.Mocked<UsersService>;
  let jwtService: jest.Mocked<JwtService>;

  beforeEach(() => {
    usersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      createWithDefaultKnowledgeBase: jest.fn(),
    } as unknown as jest.Mocked<UsersService>;

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
    } as unknown as jest.Mocked<JwtService>;

    authService = new AuthService(usersService, jwtService);
  });

  it('registers a new user and returns a token', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    usersService.createWithDefaultKnowledgeBase.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash: 'hashed',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const result = await authService.register({
      email: 'alice@example.com',
      name: 'Alice',
      password: 'strongpassword123',
    });

    expect(result.accessToken).toBe('signed-jwt-token');
    expect(result.user.email).toBe('alice@example.com');
    expect(usersService.createWithDefaultKnowledgeBase).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate email registration', async () => {
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash: 'hashed',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      authService.register({
        email: 'alice@example.com',
        name: 'Alice',
        password: 'strongpassword123',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects invalid login password', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 10);
    usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      authService.login({
        email: 'alice@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
