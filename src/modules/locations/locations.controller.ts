import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { LocationsService } from './locations.service.js';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Get('departments')
  listDepartments() {
    return this.locationsService.listDepartments();
  }

  @Get('departments/:departmentId/municipalities')
  listMunicipalities(@Param('departmentId', ParseIntPipe) departmentId: number) {
    return this.locationsService.listMunicipalitiesByDepartment(departmentId);
  }
}
