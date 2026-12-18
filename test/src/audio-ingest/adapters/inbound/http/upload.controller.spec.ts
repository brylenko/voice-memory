import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UploadController } from '../../../../../../src/audio-ingest/adapters/inbound/http/upload.controller.ts';
import {
  InsufficientBalanceError,
  TrackAlreadyProcessingError,
  TrackNotFoundError,
  TrackOwnershipError,
} from '../../../../../../src/audio-ingest/application/errors.ts';

function setup(existingUser: { id: string } | null = { id: 'u1' }) {
  const requestUpload = { execute: jest.fn().mockResolvedValue({ trackId: 't1', uploadUrl: 'https://put', expiresInSeconds: 900 }) };
  const completeUpload = { execute: jest.fn().mockResolvedValue({ trackId: 't1', status: 'PROCESSING' }) };
  const users = {
    findOneBy: jest.fn().mockResolvedValue(existingUser),
    create: jest.fn((x) => x),
    save: jest.fn(async (x) => ({ id: 'new-user', ...x })),
  };
  const controller = new UploadController(requestUpload as never, completeUpload as never, users as never);
  return { requestUpload, completeUpload, users, controller };
}
const req = { deviceSerial: 'SN1' } as never;

describe('UploadController', () => {
  it('requests an upload URL for the device user, iot-device by default', async () => {
    const { requestUpload, controller } = setup();

    await expect(controller.requestUploadUrl({ durationSeconds: 30, fileName: 'a.ogg' } as never, req))
      .resolves.toEqual({ trackId: 't1', uploadUrl: 'https://put', expiresInSeconds: 900 });
    expect(requestUpload.execute).toHaveBeenCalledWith({
      userId: 'u1', channel: 'iot-device', durationSeconds: 30, suggestedFileName: 'a.ogg',
    });
  });

  it('creates the user on first upload from a device and keeps the wear-os channel', async () => {
    const { requestUpload, users, controller } = setup(null);

    await controller.requestUploadUrl({ durationSeconds: 30, fileName: 'a.m4a', channel: 'wear-os' } as never, req);

    expect(users.save).toHaveBeenCalledWith({ deviceId: 'SN1' });
    expect(requestUpload.execute.mock.calls[0][0]).toMatchObject({ userId: 'new-user', channel: 'wear-os' });
  });

  it('answers 403 when the balance is too low', async () => {
    const { requestUpload, controller } = setup();
    requestUpload.execute.mockRejectedValue(new InsufficientBalanceError(5, 1));

    await expect(controller.requestUploadUrl({ durationSeconds: 300, fileName: 'a' } as never, req))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('accepts a completed upload', async () => {
    const { completeUpload, controller } = setup();

    await expect(controller.completeUploadEndpoint({ trackId: 't1' }, req)).resolves.toEqual({
      trackId: 't1', status: 'PROCESSING', message: 'Upload accepted, processing started',
    });
    expect(completeUpload.execute).toHaveBeenCalledWith({ trackId: 't1', userId: 'u1' });
  });

  it.each([
    [new TrackNotFoundError('t1'), NotFoundException],
    [new TrackOwnershipError('t1'), ForbiddenException],
  ])('maps %s to an HTTP error', async (error, httpError) => {
    const { completeUpload, controller } = setup();
    completeUpload.execute.mockRejectedValue(error);

    await expect(controller.completeUploadEndpoint({ trackId: 't1' }, req)).rejects.toBeInstanceOf(httpError);
  });

  it('treats a repeated complete as success, so device retries are harmless', async () => {
    const { completeUpload, controller } = setup();
    completeUpload.execute.mockRejectedValue(new TrackAlreadyProcessingError('t1', 'PROCESSING'));

    await expect(controller.completeUploadEndpoint({ trackId: 't1' }, req))
      .resolves.toEqual({ message: 'Track t1 is already PROCESSING — duplicate complete-upload ignored' });
  });

  it('passes unknown errors through', async () => {
    const { completeUpload, controller } = setup();
    completeUpload.execute.mockRejectedValue(new Error('db down'));

    await expect(controller.completeUploadEndpoint({ trackId: 't1' }, req)).rejects.toThrow('db down');
  });
});
