import { validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  it('aceita configuração segura mínima', () => {
    const config = {
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/logistics',
      JWT_SECRET: 'a-secure-secret-with-more-than-32-characters',
      PORT: '3000',
    };
    expect(validateEnvironment(config)).toBe(config);
  });

  it('recusa segredo JWT curto e banco fora do PostgreSQL', () => {
    expect(() =>
      validateEnvironment({ DATABASE_URL: 'sqlite://local', JWT_SECRET: 'short' }),
    ).toThrow(/DATABASE_URL.*JWT_SECRET/);
  });
});
