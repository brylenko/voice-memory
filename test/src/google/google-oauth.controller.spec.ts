import { GoogleOAuthController } from '../../../src/google/google-oauth.controller.ts';

function setup(opts: { userId?: string | null; exchange?: jest.Mock } = {}) {
  const calendar = {
    exchangeCode: opts.exchange ?? jest.fn().mockResolvedValue({ accessToken: 'at', refreshToken: 'rt', expiry: new Date(0) }),
  };
  const state = { consume: jest.fn().mockReturnValue(opts.userId === undefined ? 'u1' : opts.userId) };
  const users = { update: jest.fn().mockResolvedValue(undefined) };
  const res = { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() };
  return { calendar, state, users, res, controller: new GoogleOAuthController(calendar as never, state as never, users as never) };
}

describe('GoogleOAuthController.callback', () => {
  it('stores the tokens for the user the state belongs to', async () => {
    const { calendar, state, users, res, controller } = setup();

    await controller.callback('code-1', 'state-1', res as never);

    expect(state.consume).toHaveBeenCalledWith('state-1');
    expect(calendar.exchangeCode).toHaveBeenCalledWith('code-1');
    expect(users.update).toHaveBeenCalledWith('u1', { googleAccessToken: 'at', googleRefreshToken: 'rt', googleTokenExpiry: new Date(0) });
    expect(res.status).not.toHaveBeenCalled();
    expect(res.send.mock.calls[0][0]).toContain('Google Calendar connected');
  });

  it.each([['', 's'], ['c', '']])('answers 400 when code=%j or state=%j is missing', async (code, st) => {
    const { state, res, controller } = setup();

    await controller.callback(code, st, res as never);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(state.consume).not.toHaveBeenCalled();
  });

  it('rejects an unknown or replayed state without exchanging the code', async () => {
    const { calendar, res, controller } = setup({ userId: null });

    await controller.callback('code', 'used-state', res as never);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(calendar.exchangeCode).not.toHaveBeenCalled();
  });

  it('answers 500 without the error text when Google refuses the code', async () => {
    const { users, res, controller } = setup({ exchange: jest.fn().mockRejectedValue(new Error('invalid_grant: secret detail')) });

    await controller.callback('code', 'state', res as never);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.send.mock.calls[0][0]).not.toContain('secret detail');
    expect(users.update).not.toHaveBeenCalled();
  });
});
