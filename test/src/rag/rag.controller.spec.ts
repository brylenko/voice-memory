import { SearchController } from '../../../src/rag/rag.controller.ts';

function setup(user: { id: string } | null) {
  const rag = { ask: jest.fn().mockResolvedValue({ answer: 'yes', sourceChunks: [] }) };
  const users = { findOneBy: jest.fn().mockResolvedValue(user) };
  return { rag, users, controller: new SearchController(rag as never, users as never) };
}

describe('SearchController.ask', () => {
  it("asks RAG on behalf of the device's user", async () => {
    const { rag, users, controller } = setup({ id: 'u1' });

    await expect(controller.ask({ query: 'what did Bob say?' } as never, { deviceSerial: 'SN1' } as never))
      .resolves.toEqual({ answer: 'yes', sourceChunks: [] });
    expect(users.findOneBy).toHaveBeenCalledWith({ deviceId: 'SN1' });
    expect(rag.ask).toHaveBeenCalledWith('u1', 'what did Bob say?');
  });

  it('answers without RAG for a device with no user yet', async () => {
    const { rag, controller } = setup(null);

    const res = await controller.ask({ query: 'q' } as never, { deviceSerial: 'SN2' } as never);

    expect(res).toEqual({ answer: 'No recordings found for this device.', sourceChunks: [] });
    expect(rag.ask).not.toHaveBeenCalled();
  });
});
