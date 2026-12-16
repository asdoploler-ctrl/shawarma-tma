-- Stage 10 uses the operator workflow names from the project guide.
alter table orders drop constraint if exists orders_status_check;
update orders set status = case status
  when 'preparing' then 'cooking'
  when 'ready' then 'delivering'
  when 'completed' then 'done'
  else status
end;
alter table orders add constraint orders_status_check
  check (status in ('new', 'accepted', 'cooking', 'delivering', 'done', 'cancelled'));
alter table orders add column if not exists notify_error text;
