import { PlaceHolderImages } from '@/lib/placeholder-images';
import type { User, Group, Expense, Balance } from './definitions';

// Mock Users
export const users: User[] = [
  { id: 'user-1', name: 'Tunde Adebayo', avatarUrl: PlaceHolderImages.find(img => img.id === 'user-avatar-1')?.imageUrl || '', email: 'tunde@example.com' },
  { id: 'user-2', name: 'Sola Ojo', avatarUrl: PlaceHolderImages.find(img => img.id === 'user-avatar-2')?.imageUrl || '', email: 'sola@example.com' },
  { id: 'user-3', name: 'Chiamaka Nwosu', avatarUrl: PlaceHolderImages.find(img => img.id === 'user-avatar-3')?.imageUrl || '', email: 'chiamaka@example.com' },
  { id: 'user-4', name: 'Bukola Adeyemi', avatarUrl: PlaceHolderImages.find(img => img.id === 'user-avatar-4')?.imageUrl || '', email: 'bukola@example.com' },
];

export const currentUser: User = users[0];

// Mock Expenses
export const expenses: Expense[] = [
  {
    id: 'exp-1',
    groupId: 'group-1',
    description: 'Generator Fuel',
    amount: 20000,
    paidBy: 'user-1',
    date: '2024-07-20T10:00:00Z',
    category: 'Utilities',
    isPayWhenYouCan: false,
    splits: [
      { userId: 'user-1', amount: 5000, isPaid: true },
      { userId: 'user-2', amount: 5000, isPaid: false },
      { userId: 'user-3', amount: 5000, isPaid: true },
      { userId: 'user-4', amount: 5000, isPaid: false },
    ],
  },
  {
    id: 'exp-2',
    groupId: 'group-1',
    description: 'NEPA Bill',
    amount: 15000,
    paidBy: 'user-3',
    date: '2024-07-18T14:30:00Z',
    category: 'Utilities',
    isPayWhenYouCan: true,
    splits: [
      { userId: 'user-1', amount: 3750, isPaid: false },
      { userId: 'user-2', amount: 3750, isPaid: false },
      { userId: 'user-3', amount: 3750, isPaid: true },
      { userId: 'user-4', amount: 3750, isPaid: true },
    ],
  },
  {
    id: 'exp-3',
    groupId: 'group-2',
    description: 'Aso-Ebi Contribution',
    amount: 30000,
    paidBy: 'user-2',
    date: '2024-06-25T09:00:00Z',
    category: 'Contribution',
    isPayWhenYouCan: false,
    splits: [
      { userId: 'user-2', amount: 30000, isPaid: true },
      { userId: 'user-4', amount: 30000, isPaid: false },
    ],
  },
   {
    id: 'exp-4',
    groupId: 'group-2',
    description: 'Small chops for bridal shower',
    amount: 10000,
    paidBy: 'user-4',
    date: '2024-07-02T18:00:00Z',
    category: 'Food',
    isPayWhenYouCan: false,
    splits: [
      { userId: 'user-2', amount: 5000, isPaid: false },
      { userId: 'user-4', amount: 5000, isPaid: true },
    ],
  },
];

// Mock Groups
export const groups: Group[] = [
  {
    id: 'group-1',
    name: 'Room 4 NEPA & Water',
    iconUrl: PlaceHolderImages.find(img => img.id === 'group-icon-6')?.imageUrl || '',
    creatorId: 'user-1',
    type: 'house',
    inviteCode: 'ABX92K',
    members: users.map(u => ({ ...u, balance: 0 })),
    expenses: expenses.filter(e => e.groupId === 'group-1'),
  },
  {
    id: 'group-2',
    name: 'Aso-Ebi – Shade’s Wedding',
    iconUrl: PlaceHolderImages.find(img => img.id === 'group-icon-4')?.imageUrl || '',
    creatorId: 'user-2',
    type: 'event',
    inviteCode: 'CDY34L',
    members: [users[1], users[3]].map(u => ({ ...u, balance: 0 })),
    expenses: expenses.filter(e => e.groupId === 'group-2'),
  },
  {
    id: 'group-3',
    name: 'Ibadan Road Trip',
    iconUrl: PlaceHolderImages.find(img => img.id === 'group-icon-5')?.imageUrl || '',
    creatorId: 'user-1',
    type: 'friends',
    inviteCode: 'EFZ56M',
    members: [users[0], users[1], users[2]].map(u => ({ ...u, balance: 0 })),
    expenses: [],
  },
];

// Calculate balances
export function getBalances(userId: string): Balance {
  let owed = 0; // Amount others have pending to the current user
  let owes = 0; // Amount the current user has pending to others

  expenses.forEach(expense => {
    // If the current user paid, they get back from others
    if (expense.paidBy === userId) {
      expense.splits.forEach(split => {
        if (split.userId !== userId && !split.isPaid) {
          owed += split.amount;
        }
      });
    }

    // Check splits where the current user is a participant and has a pending share
    const userSplit = expense.splits.find(split => split.userId === userId);
    if (userSplit && expense.paidBy !== userId && !userSplit.isPaid) {
      owes += userSplit.amount;
    }
  });

  return {
    owed,
    owes,
    net: owed - owes,
  };
}

export const getGroupById = (id: string): Group | undefined => {
    const group = groups.find(g => g.id === id);
    if (!group) return undefined;
    
    // Calculate balances for each member within the group
    const membersWithBalances = group.members.map(member => {
        let balance = 0;
        group.expenses.forEach(expense => {
            const userSplit = expense.splits.find(s => s.userId === member.id);
            if (userSplit && !userSplit.isPaid) {
                if(expense.paidBy === member.id) {
                    // This can't happen based on isPaid logic but for completeness
                } else {
                    balance -= userSplit.amount;
                }
            }
            if(expense.paidBy === member.id) {
                expense.splits.forEach(split => {
                    if(split.userId !== member.id && !split.isPaid) {
                        balance += split.amount;
                    }
                })
            }
        });
        return { ...member, balance };
    });

    return { ...group, members: membersWithBalances };
}

export const getGroupByInviteCode = (inviteCode: string): Group | undefined => {
    return groups.find(g => g.inviteCode === inviteCode);
}
