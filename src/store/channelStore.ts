import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export interface Channel {
  id: string;
  bootcamp_id: string;
  name: string;
  description: string | null;
  is_private: boolean;
  created_by: string | null;
}

interface ChannelState {
  channels: Channel[];
  activeChannel: Channel | null;
  loading: boolean;

  fetchChannels: (bootcampId: string) => Promise<void>;
  setActiveChannel: (channelId: string) => void;
  createChannel: (bootcampId: string, name: string, isPrivate: boolean, userId: string) => Promise<void>;
}

export const useChannelStore = create<ChannelState>((set, get) => ({
  channels: [],
  activeChannel: null,
  loading: false,

  fetchChannels: async (bootcampId: string) => {
    set({ loading: true });

    // In a real app with RLS, the user would only see public channels or private ones they belong to.
    const { data, error } = await supabase
      .from('channels')
      .select('*')
      .eq('bootcamp_id', bootcampId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching channels:', error);
      set({ loading: false });
      return;
    }

    set({ channels: data || [], loading: false });

    if (data && data.length > 0) {
      set({ activeChannel: data[0] });
    } else {
      set({ activeChannel: null });
    }
  },

  setActiveChannel: (channelId: string) => {
    const channel = get().channels.find(c => c.id === channelId) || null;
    set({ activeChannel: channel });
  },

  createChannel: async (bootcampId: string, name: string, isPrivate: boolean, userId: string) => {
    set({ loading: true });

    const { data, error } = await supabase
      .from('channels')
      .insert([{
        bootcamp_id: bootcampId,
        name: name.toLowerCase().replace(/\s+/g, '-'),
        is_private: isPrivate,
        created_by: userId
      }])
      .select()
      .single();

    if (error) {
      console.error('Error creating channel:', error);
    } else if (data) {
      // If private, we also need to add the creator to channel_members
      if (isPrivate) {
        await supabase.from('channel_members').insert([{
          channel_id: data.id,
          user_id: userId,
          custom_role: 'Sub-Leader',
          can_pin_messages: true
        }]);
      }

      const newChannels = [...get().channels, data];
      set({ channels: newChannels, activeChannel: data });
    }
    set({ loading: false });
  }
}));
