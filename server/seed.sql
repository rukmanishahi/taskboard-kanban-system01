INSERT INTO users (id, name, email, password_hash) VALUES
  (1, 'Riley Chen', 'riley@taskboard.dev', '$2b$10$2NbSyKXvDiRaufllbWLixO37Zbkn4sGKhcYNct6DiahHblQzVqhy6'),
  (2, 'Jordan Lee', 'jordan@taskboard.dev', '$2b$10$2NbSyKXvDiRaufllbWLixO37Zbkn4sGKhcYNct6DiahHblQzVqhy6');

INSERT INTO boards (id, name, description, owner_id) VALUES
  (1, 'Little things, lovely days', 'A shared board for the good stuff we want to get done.', 1);

INSERT INTO board_members (board_id, user_id, role) VALUES
  (1, 1, 'owner'),
  (1, 2, 'member');

INSERT INTO columns (id, board_id, name, position) VALUES
  (1, 1, 'To do', 0),
  (2, 1, 'In progress', 1),
  (3, 1, 'Done', 2);

INSERT INTO tasks (id, board_id, column_id, title, description, priority, due_date, assignee_id, created_by, position) VALUES
  (1, 1, 1, 'Pick a picnic spot', 'Find a sunny place by the water for Saturday.', 'high', '2026-12-04', 1, 1, 0),
  (2, 1, 1, 'Send the little invites', 'A short note to everyone who should come.', 'medium', '2026-12-05', 2, 1, 1),
  (3, 1, 1, 'Make a feel-good playlist', 'Add a few songs for the walk there.', 'low', '2026-12-07', 1, 2, 2),
  (4, 1, 2, 'Gather picnic blankets', 'Check the closet before buying anything new.', 'medium', '2026-12-03', 2, 1, 0),
  (5, 1, 2, 'Bake lemon cookies', 'Use the recipe with extra zest.', 'high', '2026-12-02', 1, 2, 1),
  (6, 1, 2, 'Pick up fresh flowers', 'Something bright for the kitchen table.', 'low', '2026-12-06', 2, 2, 2),
  (7, 1, 3, 'Choose a Saturday', 'The 6th works for everyone.', 'low', '2026-12-01', 1, 1, 0),
  (8, 1, 3, 'Make a shared checklist', 'A little list so nobody forgets the good snacks.', 'medium', '2026-12-01', 2, 2, 1);

INSERT INTO comments (task_id, user_id, content) VALUES
  (1, 2, 'I found a shady spot near the old willow.'),
  (5, 1, 'The dough is chilling in the fridge already.');

INSERT INTO activity_log (task_id, user_id, action) VALUES
  (1, 1, 'created'),
  (4, 1, 'created'),
  (5, 2, 'created'),
  (7, 1, 'created');
