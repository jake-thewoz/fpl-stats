import { checkTeamId } from './checkTeamId';
import { EntryNotFoundError, fetchEntry } from './entry';
import { HttpError } from './http';

jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('./entry', () => ({ ...jest.requireActual('./entry'), fetchEntry: jest.fn() }));
const mockFetch = jest.mocked(fetchEntry);

beforeEach(() => mockFetch.mockReset());

describe('checkTeamId', () => {
  it('returns the team, looked up without stray spaces', async () => {
    mockFetch.mockResolvedValue({ entry: { id: 12, name: 'Us' } } as never);
    expect(await checkTeamId(' 0012 ')).toMatchObject({
      status: 'found',
      entry: { id: 12 },
    });
    expect(mockFetch).toHaveBeenCalledWith('0012');
  });

  it.each(['', 'abc', '0', '-4'])('rejects %p without asking FPL', async (input) => {
    expect((await checkTeamId(input)).status).toBe('invalid');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('names an ID that no team has', async () => {
    mockFetch.mockRejectedValue(new EntryNotFoundError('999'));
    expect(await checkTeamId('999')).toMatchObject({
      status: 'invalid',
      message: expect.stringContaining('No FPL team found with ID 999'),
    });
  });

  it('asks for a retry when the lookup itself fails', async () => {
    mockFetch.mockRejectedValue(new HttpError(503));
    expect(await checkTeamId('12')).toMatchObject({
      status: 'invalid',
      message: expect.stringContaining('try again'),
    });
  });
});
