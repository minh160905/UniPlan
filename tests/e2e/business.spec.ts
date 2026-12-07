import { test, expect, write, course } from './fixtures';

for (const resource of ['subjects', 'semesters'] as const) {
  test(`cancel then confirm ${resource} deletion clears dependent data and refreshed screens`, async ({page,app,account}) => {
    const {semester,subject}=await course(page.request,app.origin);
    const task=await write(page.request,app.origin,'/deadlines',{subjectId:subject.id,title:'Deadline sẽ xóa',dueAt:'2020-01-01T12:00',checklist:[{text:'Checklist sẽ xóa',done:false}]});
    const event=await write(page.request,app.origin,'/events',{subjectId:subject.id,title:'Sự kiện sẽ xóa',kind:'review',startAt:'2026-12-04T09:00',endAt:'2026-12-04T10:00'});
    await write(page.request,app.origin,`/notifications/${task.id}/read`,{});
    const keepTerm=await write(page.request,app.origin,'/semesters',{name:'Học kỳ giữ lại',start:'2026-01-01',end:'2027-12-31'});
    const keepSubject=await write(page.request,app.origin,'/subjects',{semesterId:keepTerm.id,name:'Môn giữ lại',code:'KEEP'});
    const kept=await write(page.request,app.origin,'/deadlines',{subjectId:keepSubject.id,title:'Deadline giữ lại',dueAt:'2027-01-01T12:00'});
    await page.goto(`/${resource}?semesterId=${semester.id}`);
    const card=resource==='subjects'
      ? page.locator('.subject-card').filter({has:page.getByRole('heading',{name:'Lập trình Web',exact:true})})
      : page.locator('.semester-card').filter({hasText:'Học kỳ E2E'});
    let deletes=0;
    page.on('request',request=>{if(request.method()==='DELETE') deletes++;});
    const remove = card.getByRole('button', { name: 'Xóa', exact: true });
    const canceledPrompt = page.waitForEvent('dialog');
    const firstClick = remove.click();
    const canceled = await canceledPrompt;
    expect(canceled.message()).toContain(resource==='subjects'?'Xóa môn học':'Xóa học kỳ');
    expect(canceled.message()).toContain('1 môn, 1 lịch tuần, 1 deadline, 1 sự kiện');
    await canceled.dismiss();
    await firstClick;
    await expect(card).toBeVisible();
    expect(deletes).toBe(0);
    expect((await page.request.get(app.origin+`/api/${resource}/${resource==='subjects'?subject.id:semester.id}`)).status()).toBe(200);
    const acceptedPrompt = page.waitForEvent('dialog');
    const secondClick = remove.click();
    await (await acceptedPrompt).accept();
    await secondClick;
    await expect(card).toHaveCount(0);
    expect(deletes).toBe(1);
    for(const path of [`/subjects/${subject.id}`,`/deadlines/${task.id}`,`/events/${event.id}`]) expect((await page.request.get(app.origin+'/api'+path)).status()).toBe(404);
    expect((await page.request.get(app.origin+`/api/deadlines/${kept.id}`)).status()).toBe(200);
    for(const [table,column,id] of [['class_slots','subject_id',subject.id],['checklist_items','deadline_id',task.id],['notification_reads','deadline_id',task.id]] as const)
      expect((await app.database.get(`SELECT count(*) AS n FROM ${table} WHERE ${column}=?`,id))?.n).toBe(0);
    await page.goto('/calendar?view=list&date=2026-12-04');
    await expect(page.getByRole('button',{name:/Sự kiện sẽ xóa/})).toHaveCount(0);
    await page.goto('/deadlines?semesterId='+keepTerm.id);
    await expect(page.getByRole('button',{name:/^Deadline giữ lại/})).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button',{name:/^Deadline giữ lại/})).toBeVisible();
    await expect(page.getByRole('button',{name:/^Deadline sẽ xóa/})).toHaveCount(0);
  });
}

test('notification popover marks one/all read and profile toggle hides then restores reminders',async({page,app,account})=>{
  const {subject}=await course(page.request,app.origin);
  for(const title of ['Nhắc việc thứ nhất','Nhắc việc thứ hai']) await write(page.request,app.origin,'/deadlines',{subjectId:subject.id,title,dueAt:'2020-01-01T12:00'});
  await page.goto('/');
  const bell=()=>page.getByRole('button',{name:/^Thông báo \(/});
  await expect(bell()).toHaveAccessibleName('Thông báo (2 chưa đọc)');
  await bell().click();
  await page.getByRole('button',{name:/Nhắc việc thứ nhất.*Chưa đọc/}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(bell()).toHaveAccessibleName('Thông báo (1 chưa đọc)');
  await page.keyboard.press('Escape');
  if(await page.getByRole('button',{name:'Đánh dấu đã đọc',exact:true}).count()===0) await bell().click();
  await page.getByRole('button',{name:'Đánh dấu đã đọc',exact:true}).click();
  await expect(bell()).toHaveAccessibleName('Thông báo (0 chưa đọc)');
  await expect(page.getByRole('button',{name:'Đánh dấu đã đọc',exact:true})).toBeDisabled();
  await page.goto('/profile');
  const toggle=page.getByRole('checkbox',{name:'Nhắc việc trong ứng dụng'});
  // Settings are server-controlled: wait for the saved state, not an immediate DOM toggle.
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await bell().click();
  await expect(page.getByText('Chưa có nhắc việc.',{exact:true})).toBeVisible();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByRole('button',{name:/Nhắc việc thứ nhất/})).toBeVisible();
  await expect(bell()).toHaveAccessibleName('Thông báo (0 chưa đọc)');
  await page.reload();
  await expect(toggle).toBeChecked();
  await expect(bell()).toHaveAccessibleName('Thông báo (0 chưa đọc)');
});
