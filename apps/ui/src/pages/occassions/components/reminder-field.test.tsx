import { Month, Occasion, OccasionType } from '@occasions/types';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import OccassionsService from '../../../services/Occassions.service';
import { render } from '../../../test/utils';
import AddOccasionDialog from './add-occassion-dialog';
import EditOccasionDialog from './edit-occasion-dialog';

vi.mock('../../../services/Occassions.service', () => ({
  default: {
    addOccasion: vi.fn().mockResolvedValue({}),
    editOccasion: vi.fn().mockResolvedValue({}),
  },
}));

const mockAddOccasion = OccassionsService.addOccasion as ReturnType<typeof vi.fn>;
const mockEditOccasion = OccassionsService.editOccasion as ReturnType<typeof vi.fn>;

type User = ReturnType<typeof userEvent.setup>;

/** Open a Mantine Select by its label and pick an option. */
const pick = async (user: User, label: RegExp, option: string) => {
  await user.click(screen.getByRole('textbox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
};

describe('Advance reminder field', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Add dialog', () => {
    const fillRequiredFields = async (user: User) => {
      await user.type(screen.getByRole('textbox', { name: /Name/ }), 'Mum');
      await pick(user, /Select Occassion Type/, OccasionType.BIRTHDAY);
      await pick(user, /Select Month/, Month.MARCH);
      await pick(user, /Select Day/, '10');
    };

    it('defaults to "None" and sends remindDaysBefore: null', async () => {
      const user = userEvent.setup();
      render(<AddOccasionDialog opened onClose={vi.fn()} userId="user-123" />);

      expect(screen.getByRole('textbox', { name: /Remind me in advance/ })).toHaveValue('None');
      expect(screen.getByText("You'll also get a text on the day itself.")).toBeInTheDocument();

      await fillRequiredFields(user);
      await user.click(screen.getByRole('button', { name: 'Add' }));

      await waitFor(() => expect(mockAddOccasion).toHaveBeenCalled());
      expect(mockAddOccasion.mock.calls[0][0]).toMatchObject({
        name: 'Mum',
        month: Month.MARCH,
        day: 10,
        remindDaysBefore: null,
      });
    });

    it('sends the chosen lead time as a number', async () => {
      const user = userEvent.setup();
      render(<AddOccasionDialog opened onClose={vi.fn()} userId="user-123" />);

      await fillRequiredFields(user);
      await pick(user, /Remind me in advance/, '3 days before');
      await user.click(screen.getByRole('button', { name: 'Add' }));

      await waitFor(() => expect(mockAddOccasion).toHaveBeenCalled());
      expect(mockAddOccasion.mock.calls[0][0]).toMatchObject({ remindDaysBefore: 3 });
    });

    it('offers exactly None, 1, 3, 7 and 14 days before', async () => {
      const user = userEvent.setup();
      render(<AddOccasionDialog opened onClose={vi.fn()} userId="user-123" />);

      await user.click(screen.getByRole('textbox', { name: /Remind me in advance/ }));
      const options = await screen.findAllByRole('option');

      expect(options.map((o) => o.textContent)).toEqual([
        'None',
        '1 day before',
        '3 days before',
        '7 days before',
        '14 days before',
      ]);
    });
  });

  describe('Edit dialog', () => {
    const occasion: Occasion = {
      id: 'occ-1',
      userId: 'user-123',
      name: 'Mum',
      occasionType: OccasionType.BIRTHDAY,
      month: Month.MARCH,
      day: 10,
      remindDaysBefore: 7,
    };

    it('is pre-filled with the saved lead time', () => {
      render(<EditOccasionDialog occasion={occasion} onClose={vi.fn()} />);

      expect(screen.getByRole('textbox', { name: /Remind me in advance/ })).toHaveValue('7 days before');
    });

    it('sends null when changed to "None"', async () => {
      const user = userEvent.setup();
      render(<EditOccasionDialog occasion={occasion} onClose={vi.fn()} />);

      await pick(user, /Remind me in advance/, 'None');
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(mockEditOccasion).toHaveBeenCalled());
      const [id, userId, payload] = mockEditOccasion.mock.calls[0];
      expect(id).toBe('occ-1');
      expect(userId).toBe('user-123');
      expect(payload).toMatchObject({ name: 'Mum', day: 10, remindDaysBefore: null });
    });

    it('sends the new lead time when changed', async () => {
      const user = userEvent.setup();
      render(<EditOccasionDialog occasion={occasion} onClose={vi.fn()} />);

      await pick(user, /Remind me in advance/, '1 day before');
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(mockEditOccasion).toHaveBeenCalled());
      expect(mockEditOccasion.mock.calls[0][2]).toMatchObject({ remindDaysBefore: 1 });
    });
  });
});
