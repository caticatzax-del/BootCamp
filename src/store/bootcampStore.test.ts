import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useBootcampStore } from './bootcampStore';
import { supabase } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => {
  const supabaseMock = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    single: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
  };
  return {
    supabase: supabaseMock,
  };
});

describe('useBootcampStore', () => {
  const initialState = useBootcampStore.getState();

  beforeEach(() => {
    // Reset store state
    useBootcampStore.setState(initialState, true);
    vi.clearAllMocks();
  });

  it('should have correct initial state', () => {
    const state = useBootcampStore.getState();
    expect(state.bootcamps).toEqual([]);
    expect(state.activeBootcamp).toBeNull();
    expect(state.members).toEqual([]);
    expect(state.loading).toBe(false);
  });

  describe('fetchBootcamps', () => {
    it('should set bootcamps and active bootcamp on success', async () => {
      const mockBootcamp = { id: 'bc-1', name: 'Test Bootcamp', owner_id: 'user-1' };

      // Mock the supabase response
      const eqMock = vi.fn().mockResolvedValue({
        data: [{ bootcamps: mockBootcamp }],
        error: null,
      });
      (supabase.from as any).mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: eqMock,
        }),
      });

      // Need to mock the active bootcamp members fetch that gets triggered
      const membersEqMock = vi.fn().mockResolvedValue({
        data: [],
        error: null,
      });

      const originalFrom = supabase.from as any;
      (supabase.from as any).mockImplementation((table: string) => {
          if(table === 'bootcamp_members') {
              return {
                  select: vi.fn().mockImplementation((query: string) => {
                      if(query === 'bootcamps(*)') {
                          return { eq: eqMock };
                      }
                      return { eq: membersEqMock };
                  })
              };
          }
          return originalFrom(table);
      });

      const store = useBootcampStore.getState();
      await store.fetchBootcamps('user-1');

      const newState = useBootcampStore.getState();
      expect(newState.bootcamps).toEqual([mockBootcamp]);
      expect(newState.activeBootcamp).toEqual(mockBootcamp);
      expect(newState.loading).toBe(false);
    });

    it('should handle error when fetching bootcamps', async () => {
      const eqMock = vi.fn().mockResolvedValue({
        data: null,
        error: new Error('Failed to fetch'),
      });
      (supabase.from as any).mockImplementation((table: string) => ({
          select: vi.fn().mockReturnValue({ eq: eqMock })
      }));

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const store = useBootcampStore.getState();
      await store.fetchBootcamps('user-1');

      const newState = useBootcampStore.getState();
      expect(newState.bootcamps).toEqual([]);
      expect(newState.activeBootcamp).toBeNull();
      expect(newState.loading).toBe(false);
      expect(consoleErrorSpy).toHaveBeenCalled();

      consoleErrorSpy.mockRestore();
    });
  });

  describe('setActiveBootcamp', () => {
    it('should set active bootcamp and fetch members', async () => {
      const mockBootcamp = { id: 'bc-1', name: 'Test Bootcamp', owner_id: 'user-1', description: null };
      const mockMember = { id: 'member-1', user_id: 'user-1', role: 'trainer' };

      useBootcampStore.setState({ bootcamps: [mockBootcamp] });

      const eqMock = vi.fn().mockResolvedValue({
        data: [mockMember],
        error: null,
      });
      (supabase.from as any).mockImplementation((table: string) => ({
          select: vi.fn().mockReturnValue({ eq: eqMock })
      }));

      const store = useBootcampStore.getState();
      await store.setActiveBootcamp('bc-1');

      const newState = useBootcampStore.getState();
      expect(newState.activeBootcamp).toEqual(mockBootcamp);
      expect(newState.members).toEqual([mockMember]);
    });

    it('should set active bootcamp to null if not found', async () => {
        const store = useBootcampStore.getState();
        await store.setActiveBootcamp('non-existent');

        const newState = useBootcampStore.getState();
        expect(newState.activeBootcamp).toBeNull();
    });
  });

  describe('createBootcamp', () => {
    it('should create a bootcamp, add owner as trainer, and fetch bootcamps', async () => {
      const newBootcamp = { id: 'bc-2', name: 'New Bootcamp', description: 'Desc', owner_id: 'user-1' };

      // Mock create bootcamp
      const singleMock = vi.fn().mockResolvedValue({ data: newBootcamp, error: null });
      const insertMock = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single: singleMock }) });

      // Mock add member
      const memberInsertMock = vi.fn().mockResolvedValue({ error: null });

      // Mock fetch bootcamps query
      const fetchEqMock = vi.fn().mockResolvedValue({
          data: [{ bootcamps: newBootcamp }],
          error: null
      });

      // Mock fetch members query
      const membersEqMock = vi.fn().mockResolvedValue({
          data: [],
          error: null
      });

      (supabase.from as any).mockImplementation((table: string) => {
          if (table === 'bootcamps') {
              return { insert: insertMock };
          }
          if (table === 'bootcamp_members') {
              return {
                  insert: memberInsertMock,
                  select: vi.fn().mockImplementation((query: string) => {
                      if (query === 'bootcamps(*)') {
                          return { eq: fetchEqMock };
                      }
                      return { eq: membersEqMock };
                  })
              };
          }
      });

      const store = useBootcampStore.getState();
      const result = await store.createBootcamp('New Bootcamp', 'Desc', 'user-1');

      expect(result).toEqual(newBootcamp);
      expect(insertMock).toHaveBeenCalled();
      expect(memberInsertMock).toHaveBeenCalled();

      const newState = useBootcampStore.getState();
      expect(newState.bootcamps).toEqual([newBootcamp]);
      expect(newState.activeBootcamp).toEqual(newBootcamp);
    });

    it('should return null on error during creation', async () => {
        const singleMock = vi.fn().mockResolvedValue({ data: null, error: new Error('Failed to create') });
        const insertMock = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single: singleMock }) });

        (supabase.from as any).mockImplementation(() => ({
            insert: insertMock
        }));

        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const store = useBootcampStore.getState();
        const result = await store.createBootcamp('New Bootcamp', 'Desc', 'user-1');

        expect(result).toBeNull();
        expect(consoleErrorSpy).toHaveBeenCalled();
        consoleErrorSpy.mockRestore();
    });
  });

  describe('updateMemberRole', () => {
    it('should update member role in store on success', async () => {
      const initialMember = { id: 'member-1', bootcamp_id: 'bc-1', user_id: 'user-1', role: 'trainee' as const };
      useBootcampStore.setState({ members: [initialMember] });

      const eqMock = vi.fn().mockResolvedValue({ error: null });
      (supabase.from as any).mockImplementation(() => ({
          update: vi.fn().mockReturnValue({ eq: eqMock })
      }));

      const store = useBootcampStore.getState();
      await store.updateMemberRole('member-1', 'admin');

      const newState = useBootcampStore.getState();
      expect(newState.members[0].role).toBe('admin');
    });

    it('should not update local state on error', async () => {
        const initialMember = { id: 'member-1', bootcamp_id: 'bc-1', user_id: 'user-1', role: 'trainee' as const };
        useBootcampStore.setState({ members: [initialMember] });

        const eqMock = vi.fn().mockResolvedValue({ error: new Error('Failed to update') });
        (supabase.from as any).mockImplementation(() => ({
            update: vi.fn().mockReturnValue({ eq: eqMock })
        }));

        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const store = useBootcampStore.getState();
        await store.updateMemberRole('member-1', 'admin');

        const newState = useBootcampStore.getState();
        expect(newState.members[0].role).toBe('trainee');
        expect(consoleErrorSpy).toHaveBeenCalled();
        consoleErrorSpy.mockRestore();
      });
  });
});
