import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTaskDto } from '../../tasks/dto/create-task.dto';
import { CreateDealDto } from './create-deal.dto';

const errorsFor = async <T extends object>(cls: new () => T, body: object) =>
  (
    await validate(plainToInstance(cls, body), {
      whitelist: true,
      forbidNonWhitelisted: true,
    })
  ).map((e) => e.property);

describe('deal and task DTO validation', () => {
  const deal = {
    name: ' Deal ',
    value: '10.50',
    expectedClosingDate: '2027-03-31',
  };

  it('accepts a valid deal and trims the name', async () => {
    expect(await errorsFor(CreateDealDto, deal)).toEqual([]);
    expect(plainToInstance(CreateDealDto, deal).name).toBe('Deal');
  });

  it.each([
    { value: '-1' },
    { value: '1.234' },
    { value: null },
    { expectedClosingDate: '2027-3-31' },
    { leadId: 'x' },
  ])('rejects deal %p', async (override) => {
    expect(
      await errorsFor(CreateDealDto, { ...deal, ...override }),
    ).not.toEqual([]);
  });

  it('requires a time zone on task due dates', async () => {
    const task = {
      title: 'Call',
      dueDate: '2027-01-15T10:00:00Z',
      leadId: '6f1c2a54-0b8e-4a4f-9d2b-1f7d3c1e9a10',
    };
    expect(await errorsFor(CreateTaskDto, task)).toEqual([]);
    expect(
      await errorsFor(CreateTaskDto, {
        ...task,
        dueDate: '2027-01-15T10:00:00',
      }),
    ).toEqual(['dueDate']);
  });
});
