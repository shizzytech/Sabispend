import type { User as SupabaseUser } from '@supabase/supabase-js';

export type User = {
  id: string;
  name: string;
  avatarUrl: string;
  email: string;
};

export type Member = User & {
  balance: number;
};

export type ExpenseSplit = {
  userId: string;
  amount: number;
  isPaid: boolean;
};

export type Expense = {
  id: string;
  groupId: string;
  description: string;
  amount: number;
  paidBy: string; // userId
  date: string;
  category: string;
  splits: ExpenseSplit[];
  isPayWhenYouCan: boolean;
};

export type GroupType = 'friends' | 'house' | 'church' | 'event' | 'custom';

export type Group = {
  id:string;
  name: string;
  iconUrl: string;
  type: GroupType;
  members: Member[];
  expenses: Expense[];
  creatorId: string;
  inviteCode: string;
};

export type AppUser = SupabaseUser;

export type Balance = {
  owed: number;
  owes: number;
  net: number;
};
