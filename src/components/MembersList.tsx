'use client';

import { useMemo } from 'react';
import { useBootcampStore, BootcampMember } from '@/store/bootcampStore';
import { useAuthStore } from '@/store/authStore';

export default function MembersList() {
  const { members, activeBootcamp, updateMemberRole } = useBootcampStore();
  const { user } = useAuthStore();

  // Group members by role
  const roles = useMemo(() => {
    const grouped = {
      trainer: [] as BootcampMember[],
      admin: [] as BootcampMember[],
      group_leader: [] as BootcampMember[],
      trainee: [] as BootcampMember[]
    };

    for (let i = 0; i < members.length; i++) {
      const member = members[i];
      const role = member.role;
      if (role === 'trainer') grouped.trainer.push(member);
      else if (role === 'admin') grouped.admin.push(member);
      else if (role === 'group_leader') grouped.group_leader.push(member);
      else if (role === 'trainee') grouped.trainee.push(member);
    }

    return grouped;
  }, [members]);

  if (!activeBootcamp) return null;

  // Check if current user can manage roles (Trainer or Admin)
  const currentUserMember = members.find(m => m.user_id === user?.id);
  const canManageRoles = currentUserMember?.role === 'trainer' || currentUserMember?.role === 'admin';

  const roleColors = {
    trainer: 'text-yellow-500 bg-yellow-500/10',
    admin: 'text-red-400 bg-red-400/10',
    group_leader: 'text-purple-400 bg-purple-400/10',
    trainee: 'text-gray-300 bg-gray-600/50'
  };

  const renderGroup = (title: string, groupMembers: BootcampMember[]) => {
    if (groupMembers.length === 0) return null;
    return (
      <div className="mb-4">
        <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
          {title} — {groupMembers.length}
        </div>
        {groupMembers.map(member => (
          <div key={member.id} className="group flex items-center px-2 py-1 rounded hover:bg-gray-700 cursor-pointer mb-1 relative">
            <div className={`w-8 h-8 rounded-full mr-2 flex items-center justify-center font-bold text-xs ${roleColors[member.role as keyof typeof roleColors]}`}>
              {member.profiles?.email?.charAt(0).toUpperCase() || '?'}
            </div>
            <div className="flex-1 truncate">
              <span className={`text-sm ${member.role === 'trainer' ? 'text-yellow-500' : member.role === 'admin' ? 'text-red-400' : member.role === 'group_leader' ? 'text-purple-400' : 'text-gray-300'}`}>
                {member.profiles?.username || member.profiles?.email?.split('@')[0]}
              </span>
            </div>

            {/* Quick Role Management Tooltip/Dropdown mock */}
            {canManageRoles && member.user_id !== user?.id && (
              <div className="hidden group-hover:flex absolute right-2 bg-gray-900 border border-gray-600 rounded text-xs overflow-hidden z-10">
                {['admin', 'group_leader', 'trainee'].map(r => (
                  <button
                    key={r}
                    onClick={() => updateMemberRole(member.id, r)}
                    className="px-2 py-1 hover:bg-gray-700 text-gray-300 capitalize"
                  >
                    {r.replace('_', ' ')}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="w-60 bg-gray-800 hidden lg:flex flex-col flex-shrink-0 border-l border-gray-700">
      <div className="p-4 flex-1 overflow-y-auto">
        {renderGroup('Trainers', roles.trainer)}
        {renderGroup('Admins', roles.admin)}
        {renderGroup('Group Leaders', roles.group_leader)}
        {renderGroup('Trainees', roles.trainee)}
      </div>
    </div>
  );
}
