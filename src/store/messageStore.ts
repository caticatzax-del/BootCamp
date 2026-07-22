import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export interface Message {
  id: string;
  channel_id: string;
  user_id: string;
  content: string | null;
  file_url: string | null;
  file_type: string | null;
  is_pinned: boolean;
  created_at: string;
  profiles?: { email: string; username: string | null };
  reactions?: Record<string, unknown>[];
  helpful_votes?: Record<string, unknown>[];
  helpful_count?: number;
}

// Every read of a message needs the author profile and its vote/reaction rows,
// so the shape stays identical whether a message arrives from a fetch, a send,
// or a realtime echo.
const MESSAGE_SELECT = `
  *,
  profiles(email, username),
  reactions(*),
  helpful_votes(*)
`;

interface MessageState {
  messages: Message[];
  loading: boolean;
  error: string | null;

  fetchMessages: (channelId: string) => Promise<void>;
  sendMessage: (channelId: string, userId: string, content: string, fileUrl?: string, fileType?: string) => Promise<string | null>;
  addMessage: (message: Message) => void;
  updateMessage: (message: Message) => void;
  deleteMessage: (messageId: string) => void;
  clearError: () => void;
}

export const useMessageStore = create<MessageState>((set, get) => ({
  messages: [],
  loading: false,
  error: null,

  fetchMessages: async (channelId: string) => {
    set({ loading: true });

    const { data, error } = await supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('channel_id', channelId)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching messages:', error);
      set({ loading: false, error: error.message });
      return;
    }

    // Process helpful_count locally for prototype
    const processedData = (data ?? []).map(msg => ({
      ...msg,
      helpful_count: msg.helpful_votes?.length || 0
    }));

    set({ messages: processedData, loading: false, error: null });
  },

  // Returns an error message on failure, null on success.
  //
  // The insert selects the row straight back and renders it locally rather than
  // waiting for the realtime echo. Realtime only delivers if the table is in the
  // `supabase_realtime` publication, which is NOT the default for tables created
  // by running schema.sql — so relying on the echo alone made every sent message
  // disappear into the database with no feedback. addMessage dedups by id, so
  // when realtime IS live the echo is a no-op instead of a duplicate.
  sendMessage: async (channelId, userId, content, fileUrl, fileType) => {
    const { data, error } = await supabase
      .from('messages')
      .insert([{
        channel_id: channelId,
        user_id: userId,
        content: content || null,
        file_url: fileUrl || null,
        file_type: fileType || null
      }])
      .select(MESSAGE_SELECT)
      .single();

    if (error) {
      console.error('Error sending message:', error);
      set({ error: error.message });
      return error.message;
    }

    get().addMessage({ ...data, helpful_count: data.helpful_votes?.length || 0 } as Message);
    set({ error: null });
    return null;
  },

  addMessage: (message) => set((state) => {
    if (state.messages.find(m => m.id === message.id)) return state;
    return { messages: [...state.messages, message] };
  }),

  updateMessage: (message) => set((state) => ({
    messages: state.messages.map(m => m.id === message.id ? message : m)
  })),

  deleteMessage: (messageId) => set((state) => ({
    messages: state.messages.filter(m => m.id !== messageId)
  })),

  clearError: () => set({ error: null })
}));
