export type Session = { token: string; userId: number; email: string };
export type Board = { id: number; title: string };
export type Column = { id: number; board_id: number; title: string; position: number };
export type Card = {
  id: number;
  column_id: number;
  title: string;
  description: string;
  subcard_count: number;
  position: number;
};
export type Member = { user_id: number; email: string; role: "owner" | "member" };

export type Subcard = {
  id: number;
  title: string;
  description: string;
  has_photo: boolean;
  photo_version: number;
};
