import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export interface Bootcamp {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
}

export interface BootcampMember {
  id: string;
  bootcamp_id: string;
  user_id: string;
  role: 'trainer' | 'admin' | 'group_leader' | 'trainee';
  profiles?: { email: string; username: string | null };
}

interface BootcampState {
  bootcamps: Bootcamp[];
  activeBootcamp: Bootcamp | null;
  members: BootcampMember[];
  loading: boolean;

  fetchBootcamps: (userId: string) => Promise<void>;
  setActiveBootcamp: (bootcampId: string) => Promise<void>;
  createBootcamp: (name: string, description: string, userId: string) => Promise<Bootcamp | null>;
  updateMemberRole: (memberId: string, newRole: string) => Promise<void>;
}

export const useBootcampStore = create<BootcampState>((set, get) => ({
  bootcamps: [],
  activeBootcamp: null,
  members: [],
  loading: false,

  fetchBootcamps: async (userId: string) => {
    set({ loading: true });
    // Fetch bootcamps where user is a member
    const { data, error } = await supabase
      .from('bootcamp_members')
      .select('bootcamps(*)')
      .eq('user_id', userId);

    if (error) {
      console.error('Error fetching bootcamps:', error);
      set({ loading: false });
      return;
    }

    // bootcamp_id is a to-one FK, so PostgREST returns `bootcamps` as an object.
    // supabase-js widens nullable relations to an array in its types, hence the
    // cast through unknown.
    const bootcamps = data
      .map((item) => item.bootcamps)
      .filter(Boolean) as unknown as Bootcamp[];
    set({ bootcamps, loading: false });

    // Set active bootcamp if not set and bootcamps exist
    if (!get().activeBootcamp && bootcamps.length > 0) {
      get().setActiveBootcamp(bootcamps[0].id);
    }
  },

  setActiveBootcamp: async (bootcampId: string) => {
    const bootcamp = get().bootcamps.find(b => b.id === bootcampId) || null;
    set({ activeBootcamp: bootcamp });

    if (bootcampId) {
      // Fetch members
      const { data, error } = await supabase
        .from('bootcamp_members')
        .select(`
          id, bootcamp_id, user_id, role,
          profiles(email, username)
        `)
        .eq('bootcamp_id', bootcampId);

      if (!error && data) {
        set({ members: data as unknown as BootcampMember[] });
      }
    }
  },

  createBootcamp: async (name: string, description: string, userId: string) => {
    set({ loading: true });

    // 1. Create bootcamp
    const { data: bcData, error: bcError } = await supabase
      .from('bootcamps')
      .insert([{ name, description, owner_id: userId }])
      .select()
      .single();

    if (bcError || !bcData) {
      console.error('Error creating bootcamp:', bcError);
      set({ loading: false });
      return null;
    }

    // 2. Add creator as trainer
    const { error: memberError } = await supabase
      .from('bootcamp_members')
      .insert([{
        bootcamp_id: bcData.id,
        user_id: userId,
        role: 'trainer'
      }]);

    if (memberError) {
      console.error('Error adding owner as trainer:', memberError);
    }

    // Refresh
    await get().fetchBootcamps(userId);
    await get().setActiveBootcamp(bcData.id);

    set({ loading: false });
    return bcData;
  },

  updateMemberRole: async (memberId: string, newRole: string) => {
    const { error } = await supabase
      .from('bootcamp_members')
      .update({ role: newRole })
      .eq('id', memberId);

    if (!error) {
      // Update local state
      set(state => ({
        members: state.members.map(m =>
          m.id === memberId ? { ...m, role: newRole as BootcampMember['role'] } : m
        )
      }));
    } else {
      console.error('Error updating role:', error);
    }
  }
}));
