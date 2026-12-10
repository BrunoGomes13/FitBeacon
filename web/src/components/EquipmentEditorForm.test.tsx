import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { equipmentSchema, EquipmentEditorForm, toEquipmentPayload, type EquipmentFormValues } from './EquipmentEditorForm';
import type { Equipment } from '../lib/types';

afterEach(cleanup);

describe('EquipmentEditorForm', () => {
  it('valida campos obrigatórios e o formato do UUID', async () => {
    const onSubmit = vi.fn();
    render(<EquipmentEditorForm areas={[]} exercises={[]} isSaving={false} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Criar aparelho' }));

    expect(await screen.findByText('Informe ao menos 2 caracteres.')).toBeInTheDocument();
    expect(await screen.findByText('Selecione uma área.')).toBeInTheDocument();
    expect(await screen.findByText('Informe um UUID válido.')).toBeInTheDocument();
    await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
  });

  it('não mostra o mapa e preserva a posição existente ao salvar o equipamento', async () => {
    const onSubmit = vi.fn<(values: EquipmentFormValues) => Promise<void>>().mockResolvedValue(undefined);
    const equipment: Equipment = {
      _id: '0123456789abcdef01234567',
      gymId: '0123456789abcdef01234567',
      name: 'Leg press',
      areaId: {
        _id: 'abcdef0123456789abcdef01',
        name: 'Musculação',
        description: '',
        isActive: true,
      },
      position: { x: 25, y: 75 },
      beacon: {
        uuid: 'b6f2d3b0-2a7c-4c52-8e90-02bd52100001',
        major: 1,
        minor: 2,
        txPower: -59,
        rssiEnter: -70,
        rssiExit: -78,
      },
      adjustments: [],
      exerciseIds: [],
      media: {},
      isActive: true,
    };
    render(
      <EquipmentEditorForm
        areas={[]}
        equipment={equipment}
        exercises={[]}
        isSaving={false}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.queryByRole('img', { name: /planta da academia/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    const values = onSubmit.mock.calls[0][0];
    expect(toEquipmentPayload(values).position).toEqual({ x: 25, y: 75 });
    expect(equipmentSchema.shape.position.safeParse({ x: 101, y: 50 }).success).toBe(false);
  });
});
